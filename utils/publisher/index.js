const fs       = require("fs");
const path     = require("path");
const execSync = require("child_process").execSync;

const DESTINATION_PATH = "dist/";
const INDEX_PATH       = `${DESTINATION_PATH}index.html`;

function replaceRequired(content, pattern, replacement, label) {
    if (typeof content !== "string") {
        throw new TypeError(`Publisher replaceRequired(${label}): expected string content.`);
    }
    if (pattern instanceof RegExp) {
        const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
        const globalPattern = new RegExp(pattern.source, flags);
        const matches = content.match(globalPattern);
        const count = matches ? matches.length : 0;
        if (count !== 1) {
            throw new Error(`Publisher replaceRequired(${label}): expected exactly 1 match, found ${count}.`);
        }
        return content.replace(globalPattern, () => replacement);
    }
    if (typeof pattern === "string") {
        if (pattern.length === 0) {
            throw new Error(`Publisher replaceRequired(${label}): pattern string must not be empty.`);
        }
        const parts = content.split(pattern);
        const count = parts.length - 1;
        if (count !== 1) {
            throw new Error(`Publisher replaceRequired(${label}): expected exactly 1 match, found ${count}.`);
        }
        return parts[0] + replacement + parts[1];
    }
    throw new TypeError(`Publisher replaceRequired(${label}): pattern must be a RegExp or string.`);
}

function patchIndexHtml(html, options) {
    const clientVersion = options.clientVersion;
    const gameVersion = options.gameVersion;
    const gameName = options.gameName;

    let patched = replaceRequired(
        html,
        /window\.CLIENT_VERSION\s*=\s*"[^"]*";/g,
        `window.CLIENT_VERSION = "${clientVersion}";`,
        "CLIENT_VERSION",
    );
    patched = replaceRequired(
        patched,
        /window\.GAME_VERSION\s*=\s*"[^"]*";/g,
        `window.GAME_VERSION = "${gameVersion}";`,
        "GAME_VERSION",
    );
    patched = replaceRequired(
        patched,
        /<title>TinyWars<\/title>/g,
        `<title>${gameName}</title>`,
        "title",
    );
    return patched;
}

function isSourceMapPath(filePath) {
    return (typeof filePath === "string") && /\.map$/i.test(filePath);
}

function getSourceMapArchiveDir(releasePath, clientVersion) {
    if ((typeof releasePath !== "string") || (releasePath.trim().length === 0)) {
        throw new Error("Publisher getSourceMapArchiveDir: releasePath must be a non-empty string.");
    }
    if (
        (typeof clientVersion !== "string")
        || (clientVersion.trim().length === 0)
        || (clientVersion.trim() !== clientVersion)
        || (clientVersion === ".")
        || (clientVersion === "..")
        || /[\\/]/.test(clientVersion)
    ) {
        throw new Error(`Publisher getSourceMapArchiveDir: invalid clientVersion "${clientVersion}".`);
    }
    const normalized = path.resolve(releasePath);
    const releaseName = path.basename(normalized);
    if (releaseName.length === 0) {
        throw new Error(`Publisher getSourceMapArchiveDir: releasePath must not be a filesystem root: ${releasePath}`);
    }
    return path.join(path.dirname(normalized), `${releaseName}.sourcemaps`, clientVersion);
}

function collectSourceMapRelativePaths(baseDir, currentDir, fsImpl, results) {
    for (const entry of fsImpl.readdirSync(currentDir, { withFileTypes : true })) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
            collectSourceMapRelativePaths(baseDir, fullPath, fsImpl, results);
        } else if (entry.isFile() && isSourceMapPath(entry.name)) {
            results.push(path.relative(baseDir, fullPath));
        }
    }
}

function archiveSourceMaps(distPath, archiveDir, fsImpl = fs) {
    const relativePaths = [];
    collectSourceMapRelativePaths(distPath, distPath, fsImpl, relativePaths);
    if (relativePaths.length === 0) {
        return 0;
    }
    fsImpl.rmSync(archiveDir, { recursive : true, force : true });
    fsImpl.mkdirSync(archiveDir, { recursive : true });
    for (const relativePath of relativePaths) {
        const srcFile = path.join(distPath, relativePath);
        const dstFile = path.join(archiveDir, relativePath);
        fsImpl.mkdirSync(path.dirname(dstFile), { recursive : true });
        fsImpl.cpSync(srcFile, dstFile);
    }
    return relativePaths.length;
}

function copyDistToRelease(distPath, releasePath, fsImpl = fs) {
    fsImpl.rmSync(releasePath, { recursive : true, force : true });
    fsImpl.mkdirSync(releasePath, { recursive : true });
    fsImpl.cpSync(distPath, releasePath, {
        recursive : true,
        filter    : src => !isSourceMapPath(src),
    });
}

async function main() {
    const PublishConfig = require("../../../TinyWarsExternals/utils/Publisher/PublishConfig");
    const publishConfig = PublishConfig[process.argv[2]];
    if (publishConfig == null) {
        console.error(`Publisher index.js empty publishConfig!!`);
        process.exitCode = 1;
        return;
    }

    console.log(execSync(`npm run build`, { encoding : "utf8" }));

    const clientVersion = getVersion();
    const patchedHtml = patchIndexHtml(fs.readFileSync(INDEX_PATH, "utf8"), {
        clientVersion : clientVersion,
        gameVersion   : publishConfig.gameVersion,
        gameName      : publishConfig.gameName,
    });
    fs.writeFileSync(INDEX_PATH, patchedHtml);

    copyDistToRelease(DESTINATION_PATH, publishConfig.clientReleasePath);
    const archiveDir = getSourceMapArchiveDir(publishConfig.clientReleasePath, clientVersion);
    const archivedCount = archiveSourceMaps(DESTINATION_PATH, archiveDir);
    console.log(`Archived ${archivedCount} sourcemap file(s) to ${archiveDir}`);

    console.log(`Publish succeeded: ${process.argv[2]}`);
}

function getVersion(date = new Date()) {
    return `${date.getFullYear() % 100}.${getNumText(date.getMonth() + 1)}${getNumText(date.getDate())}.${getNumText(date.getHours())}${getNumText(date.getMinutes())}`;
}

function repeatString(str, times) {
    return (new Array(times + 1)).join(str);
}

function getDigitsCount(num) {
    num = Math.abs(num);
    let count = 1;
    while (num >= 10) {
        ++count;
        num = Math.floor(num / 10);
    }

    return count;
}

function getNumText(num, targetLength = 2) {
    return repeatString("0", targetLength - getDigitsCount(num)) + num;
}

module.exports = {
    replaceRequired        : replaceRequired,
    patchIndexHtml         : patchIndexHtml,
    isSourceMapPath        : isSourceMapPath,
    getSourceMapArchiveDir : getSourceMapArchiveDir,
    copyDistToRelease      : copyDistToRelease,
    archiveSourceMaps      : archiveSourceMaps,
    getVersion             : getVersion,
    main                   : main,
};

if (require.main === module) {
    main().catch(err => {
        console.error(err);
        process.exitCode = 1;
    });
}
