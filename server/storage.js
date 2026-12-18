const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

function isWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// Папка карточек людей. Локально — data/users; на Render можно подключить
// постоянный диск (/var/data) или задать FITNESS_USERS_DIR / FITNESS_DATA_DIR.
function resolveUsersDir() {
  const explicit = String(process.env.FITNESS_USERS_DIR || process.env.USERS_DIR || "").trim();
  if (explicit) {
    return path.resolve(explicit);
  }
  const dataDir = String(process.env.FITNESS_DATA_DIR || "").trim();
  if (dataDir) {
    return path.resolve(dataDir, "users");
  }
  if (process.env.RENDER && fs.existsSync("/var/data")) {
    const mount = path.join("/var/data", "users");
    if (isWritableDir(mount)) {
      return mount;
    }
  }
  return path.join(ROOT, "data", "users");
}

const USERS_DIR = resolveUsersDir();
fs.mkdirSync(USERS_DIR, { recursive: true });

module.exports = { ROOT, USERS_DIR, resolveUsersDir };
