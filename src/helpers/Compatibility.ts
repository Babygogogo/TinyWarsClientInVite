import {
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
} from "../internal.ts";

export interface CompatibilityInitOptions {
    /**
     * 为 true 时启用 history.pushState + popstate 防误退提示（A0194）。
     * 默认为 false（未来 React 路由壳可自由接管浏览器历史）。
     */
    preventBrowserBack? : boolean;
}

type HiddenKey = "hidden" | "mozHidden" | "msHidden" | "webkitHidden";

type VendorDocument = Document & {
    mozHidden?    : boolean;
    msHidden?     : boolean;
    webkitHidden? : boolean;
};

type WindowWithOpera = Window & {
    opera? : string;
};

type VisibilityEvent = Event & {
    hidden? : boolean;
};

type X5GamePlayerMessageHandler = (event: { type: string }) => void;

export const isMobileOrTablet   = checkIsMobileOrTablet();
export const isPc               = !isMobileOrTablet;

let _isInitialized                                  = false;
let _isGameHidden                                   = false;
let _preventBrowserBackRelease: (() => void) | null = null;
const _visibilityCleanups: Array<() => void>        = [];

export function init(options?: CompatibilityInitOptions): void {
    initListenersForGameShowAndHide();
    if (options?.preventBrowserBack === true) {
        enablePreventBrowserBack();
    }
}

function checkIsMobileOrTablet(): boolean {
    let check = false;
    (function (a) {
        // eslint-disable-next-line no-useless-escape
        if (/(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ip(hone|od)|iris|kindle|lge |maemo|midp|mmp|mobile.+firefox|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series(4|6)0|symbian|treo|up\.(browser|link)|vodafone|wap|windows ce|xda|xiino|android|ipad|playbook|silk/i.test(a) || /1207|6310|6590|3gso|4thp|50[1-6]i|770s|802s|a wa|abac|ac(er|oo|s\-)|ai(ko|rn)|al(av|ca|co)|amoi|an(ex|ny|yw)|aptu|ar(ch|go)|as(te|us)|attw|au(di|\-m|r |s )|avan|be(ck|ll|nq)|bi(lb|rd)|bl(ac|az)|br(e|v)w|bumb|bw\-(n|u)|c55\/|capi|ccwa|cdm\-|cell|chtm|cldc|cmd\-|co(mp|nd)|craw|da(it|ll|ng)|dbte|dc\-s|devi|dica|dmob|do(c|p)o|ds(12|\-d)|el(49|ai)|em(l2|ul)|er(ic|k0)|esl8|ez([4-7]0|os|wa|ze)|fetc|fly(\-|_)|g1 u|g560|gene|gf\-5|g\-mo|go(\.w|od)|gr(ad|un)|haie|hcit|hd\-(m|p|t)|hei\-|hi(pt|ta)|hp( i|ip)|hs\-c|ht(c(\-| |_|a|g|p|s|t)|tp)|hu(aw|tc)|i\-(20|go|ma)|i230|iac( |\-|\/)|ibro|idea|ig01|ikom|im1k|inno|ipaq|iris|ja(t|v)a|jbro|jemu|jigs|kddi|keji|kgt( |\/)|klon|kpt |kwc\-|kyo(c|k)|le(no|xi)|lg( g|\/(k|l|u)|50|54|\-[a-w])|libw|lynx|m1\-w|m3ga|m50\/|ma(te|ui|xo)|mc(01|21|ca)|m\-cr|me(rc|ri)|mi(o8|oa|ts)|mmef|mo(01|02|bi|de|do|t(\-| |o|v)|zz)|mt(50|p1|v )|mwbp|mywa|n10[0-2]|n20[2-3]|n30(0|2)|n50(0|2|5)|n7(0(0|1)|10)|ne((c|m)\-|on|tf|wf|wg|wt)|nok(6|i)|nzph|o2im|op(ti|wv)|oran|owg1|p800|pan(a|d|t)|pdxg|pg(13|\-([1-8]|c))|phil|pire|pl(ay|uc)|pn\-2|po(ck|rt|se)|prox|psio|pt\-g|qa\-a|qc(07|12|21|32|60|\-[2-7]|i\-)|qtek|r380|r600|raks|rim9|ro(ve|zo)|s55\/|sa(ge|ma|mm|ms|ny|va)|sc(01|h\-|oo|p\-)|sdk\/|se(c(\-|0|1)|47|mc|nd|ri)|sgh\-|shar|sie(\-|m)|sk\-0|sl(45|id)|sm(al|ar|b3|it|t5)|so(ft|ny)|sp(01|h\-|v\-|v )|sy(01|mb)|t2(18|50)|t6(00|10|18)|ta(gt|lk)|tcl\-|tdg\-|tel(i|m)|tim\-|t\-mo|to(pl|sh)|ts(70|m\-|m3|m5)|tx\-9|up(\.b|g1|si)|utst|v400|v750|veri|vi(rg|te)|vk(40|5[0-3]|\-v)|vm40|voda|vulc|vx(52|53|60|61|70|80|81|83|85|98)|w3c(\-| )|webc|whit|wi(g |nc|nw)|wmlb|wonu|x700|yas\-|your|zeto|zte\-/i.test(a.substr(0, 4)))
            check = true;
    }
    )((typeof navigator !== "undefined" ? (navigator.userAgent || navigator.vendor) : "") || (typeof window !== "undefined" ? (window as WindowWithOpera).opera : "") || "");
    return check;

    // (function(a,b){if(/(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ip(hone|od)|iris|kindle|lge |maemo|midp|mmp|mobile.+firefox|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series(4|6)0|symbian|treo|up\.(browser|link)|vodafone|wap|windows ce|xda|xiino/i.test(a)||/1207|6310|6590|3gso|4thp|50[1-6]i|770s|802s|a wa|abac|ac(er|oo|s\-)|ai(ko|rn)|al(av|ca|co)|amoi|an(ex|ny|yw)|aptu|ar(ch|go)|as(te|us)|attw|au(di|\-m|r |s )|avan|be(ck|ll|nq)|bi(lb|rd)|bl(ac|az)|br(e|v)w|bumb|bw\-(n|u)|c55\/|capi|ccwa|cdm\-|cell|chtm|cldc|cmd\-|co(mp|nd)|craw|da(it|ll|ng)|dbte|dc\-s|devi|dica|dmob|do(c|p)o|ds(12|\-d)|el(49|ai)|em(l2|ul)|er(ic|k0)|esl8|ez([4-7]0|os|wa|ze)|fetc|fly(\-|_)|g1 u|g560|gene|gf\-5|g\-mo|go(\.w|od)|gr(ad|un)|haie|hcit|hd\-(m|p|t)|hei\-|hi(pt|ta)|hp( i|ip)|hs\-c|ht(c(\-| |_|a|g|p|s|t)|tp)|hu(aw|tc)|i\-(20|go|ma)|i230|iac( |\-|\/)|ibro|idea|ig01|ikom|im1k|inno|ipaq|iris|ja(t|v)a|jbro|jemu|jigs|kddi|keji|kgt( |\/)|klon|kpt |kwc\-|kyo(c|k)|le(no|xi)|lg( g|\/(k|l|u)|50|54|\-[a-w])|libw|lynx|m1\-w|m3ga|m50\/|ma(te|ui|xo)|mc(01|21|ca)|m\-cr|me(rc|ri)|mi(o8|oa|ts)|mmef|mo(01|02|bi|de|do|t(\-| |o|v)|zz)|mt(50|p1|v )|mwbp|mywa|n10[0-2]|n20[2-3]|n30(0|2)|n50(0|2|5)|n7(0(0|1)|10)|ne((c|m)\-|on|tf|wf|wg|wt)|nok(6|i)|nzph|o2im|op(ti|wv)|oran|owg1|p800|pan(a|d|t)|pdxg|pg(13|\-([1-8]|c))|phil|pire|pl(ay|uc)|pn\-2|po(ck|rt|se)|prox|psio|pt\-g|qa\-a|qc(07|12|21|32|60|\-[2-7]|i\-)|qtek|r380|r600|raks|rim9|ro(ve|zo)|s55\/|sa(ge|ma|mm|ms|ny|va)|sc(01|h\-|oo|p\-)|sdk\/|se(c(\-|0|1)|47|mc|nd|ri)|sgh\-|shar|sie(\-|m)|sk\-0|sl(45|id)|sm(al|ar|b3|it|t5)|so(ft|ny)|sp(01|h\-|v\-|v )|sy(01|mb)|t2(18|50)|t6(00|10|18)|ta(gt|lk)|tcl\-|tdg\-|tel(i|m)|tim\-|t\-mo|to(pl|sh)|ts(70|m\-|m3|m5)|tx\-9|up(\.b|g1|si)|utst|v400|v750|veri|vi(rg|te)|vk(40|5[0-3]|\-v)|vm40|voda|vulc|vx(52|53|60|61|70|80|81|83|85|98)|w3c(\-| )|webc|whit|wi(g |nc|nw)|wmlb|wonu|x700|yas\-|your|zeto|zte\-/i.test(a.substr(0,4)))window.location=b})(navigator.userAgent||navigator.vendor||window.opera,'http://detectmobilebrowser.com/mobile');
}

export function setDocumentTitle(title: string): void {
    try {
        document.title = title;
    } catch {
        // nothing to do
    }
}

function initListenersForGameShowAndHide(): void {
    if (_isInitialized || (typeof window === "undefined") || (!window.document)) {
        return;
    }
    _isInitialized = true;

    const win = window;
    const doc = win.document as VendorDocument;

    if (typeof win.addEventListener === "function") {
        if (("onpageshow" in win) && ("onpagehide" in win)) {
            win.addEventListener("pagehide", onGameHide, false);
            _visibilityCleanups.push(() => {
                if (typeof win.removeEventListener === "function") {
                    win.removeEventListener("pagehide", onGameHide, false);
                }
            });
            win.addEventListener("pageshow", onGameShow, false);
            _visibilityCleanups.push(() => {
                if (typeof win.removeEventListener === "function") {
                    win.removeEventListener("pageshow", onGameShow, false);
                }
            });
        }

        const onWinQBrowserVisibilityChange = (event: VisibilityEvent): void => {
            if (event?.hidden) {
                onGameHide();
            } else {
                onGameShow();
            }
        };
        win.addEventListener("qbrowserVisibilityChange", onWinQBrowserVisibilityChange);
        _visibilityCleanups.push(() => {
            if (typeof win.removeEventListener === "function") {
                win.removeEventListener("qbrowserVisibilityChange", onWinQBrowserVisibilityChange);
            }
        });
    }

    let hidden: HiddenKey | null = null;
    if (doc.hidden != null) {
        hidden = "hidden";
    } else if (doc.mozHidden != null) {
        hidden = "mozHidden";
    } else if (doc.msHidden != null) {
        hidden = "msHidden";
    } else if (doc.webkitHidden != null) {
        hidden = "webkitHidden";
    }

    if (hidden != null) {
        if (typeof doc.addEventListener === "function") {
            const hiddenKey = hidden;
            const onDocVisibilityChange = (event: VisibilityEvent): void => {
                if ((doc[hiddenKey]) || (event?.hidden)) {
                    onGameHide();
                } else {
                    onGameShow();
                }
            };
            const changeTypeList = [
                "visibilitychange",
                "mozvisibilitychange",
                "msvisibilitychange",
                "webkitvisibilitychange",
                "qbrowserVisibilityChange",
            ];
            for (const changeType of changeTypeList) {
                doc.addEventListener(changeType, onDocVisibilityChange, false);
                _visibilityCleanups.push(() => {
                    if (typeof doc.removeEventListener === "function") {
                        doc.removeEventListener(changeType, onDocVisibilityChange, false);
                    }
                });
            }
        }
    } else if (typeof win.addEventListener === "function") {
        win.addEventListener("blur", onGameHide, false);
        _visibilityCleanups.push(() => {
            if (typeof win.removeEventListener === "function") {
                win.removeEventListener("blur", onGameHide, false);
            }
        });
        win.addEventListener("focus", onGameShow, false);
        _visibilityCleanups.push(() => {
            if (typeof win.removeEventListener === "function") {
                win.removeEventListener("focus", onGameShow, false);
            }
        });
    }

    const ua = (typeof navigator !== "undefined") ? (navigator.userAgent || ``) : ``;
    if ((/mqq/gi.test(ua))          ||
        (/mobile.*qq/gi.test(ua))   ||
        (/micromessenger/gi.test(ua))
    ) {
        if (win.browser == null) {
            win.browser = {};
        }

        const browser = win.browser;
        if (browser.execWebFn == null) {
            browser.execWebFn = {};
        }

        const execWebFn = browser.execWebFn;
        const prevHandler: X5GamePlayerMessageHandler | undefined = execWebFn.postX5GamePlayerMessage;
        const onX5GamePlayerMessage: X5GamePlayerMessageHandler = (event) => {
            const eventType = event.type;
            if (eventType == "app_enter_background") {
                onGameHide();
            } else if (eventType == "app_enter_foreground") {
                onGameShow();
            }
        };
        execWebFn.postX5GamePlayerMessage = onX5GamePlayerMessage;
        _visibilityCleanups.push(() => {
            if (execWebFn.postX5GamePlayerMessage === onX5GamePlayerMessage) {
                if (prevHandler === undefined) {
                    delete execWebFn.postX5GamePlayerMessage;
                } else {
                    execWebFn.postX5GamePlayerMessage = prevHandler;
                }
            }
        });
    }
}

export function enablePreventBrowserBack(): () => void {
    if (_preventBrowserBackRelease != null) {
        return _preventBrowserBackRelease;
    }

    if (typeof window === "undefined") {
        return () => {};
    }

    const win = window;
    if ((win.location != null) && (win.history != null) && (typeof win.history.pushState === "function")) {
        const state = {
            url : win.location.href,
        };
        win.history.pushState(state, "", win.location.href);
    }

    const onPopState = (): void => {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0194));
    };

    let hasPopStateListener = false;
    if (typeof win.addEventListener === "function") {
        win.addEventListener("popstate", onPopState, false);
        hasPopStateListener = true;
    }

    let isReleased = false;
    const release = (): void => {
        if (isReleased) {
            return;
        }
        isReleased = true;

        if (_preventBrowserBackRelease === release) {
            _preventBrowserBackRelease = null;
        }

        if (hasPopStateListener && (typeof win.removeEventListener === "function")) {
            win.removeEventListener("popstate", onPopState, false);
        }
    };

    _preventBrowserBackRelease = release;
    return release;
}

export function disablePreventBrowserBack(): void {
    const release = _preventBrowserBackRelease;
    _preventBrowserBackRelease = null;
    release?.();
}

export function isPreventBrowserBackEnabled(): boolean {
    return _preventBrowserBackRelease != null;
}

export function resetForTest(): void {
    disablePreventBrowserBack();
    while (_visibilityCleanups.length > 0) {
        _visibilityCleanups.pop()?.();
    }
    _isInitialized = false;
    _isGameHidden = false;
}

export function getIsGameHidden(): boolean {
    return _isGameHidden;
}
function setIsGameHidden(isHidden: boolean): void {
    _isGameHidden = isHidden;
}

function onGameHide(): void {
    setIsGameHidden(true);
    Notifications_Dispatcher.dispatch("GameHidden");
}
function onGameShow(): void {
    setIsGameHidden(false);
    Notifications_Dispatcher.dispatch("GameShown");
}
