function _getUrlConstructor(): typeof URL | null {
    if (typeof URL === "function") {
        return URL;
    }
    if ((typeof window !== "undefined") && (typeof window.URL === "function")) {
        return window.URL;
    }
    return null;
}

export function checkIsValidHttp(url: string): boolean {
    const UrlCtor = _getUrlConstructor();
    if (UrlCtor === null) {
        return false;
    }
    try {
        const protocol = new UrlCtor(url).protocol;
        return protocol === "http:" || protocol === "https:";
    } catch {
        return false;
    }
}

export function deriveServerHttpUrl(
    serverUrl : string | null | undefined,
    pathname  : string,
    query?    : Readonly<Record<string, string | number | null | undefined>>,
): string | null {
    if (typeof serverUrl !== "string") {
        return null;
    }
    const trimmed = serverUrl.trim();
    if (trimmed.length === 0) {
        return null;
    }

    const UrlCtor = _getUrlConstructor();
    if (UrlCtor === null) {
        return null;
    }

    let parsed: URL;
    try {
        parsed = new UrlCtor(trimmed);
    } catch {
        return null;
    }

    let targetProtocol: string;
    if ((parsed.protocol === "wss:") || (parsed.protocol === "https:")) {
        targetProtocol = "https:";
    } else if ((parsed.protocol === "ws:") || (parsed.protocol === "http:")) {
        targetProtocol = "http:";
    } else {
        return null;
    }

    if (!parsed.host) {
        return null;
    }

    const basePath       = parsed.pathname.replace(/\/+$/, "");
    const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
    let url: URL;
    try {
        url = new UrlCtor(`${targetProtocol}//${parsed.host}${basePath}${normalizedPath}`);
    } catch {
        return null;
    }

    if (query != null) {
        for (const [key, value] of Object.entries(query)) {
            if ((value === null) || (value === undefined)) {
                continue;
            }
            const stringValue = String(value);
            if (stringValue.length > 0) {
                url.searchParams.set(key, stringValue);
            }
        }
    }

    return url.toString();
}
