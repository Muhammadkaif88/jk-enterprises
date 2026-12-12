export function sanitizeDbForExport(db) {
  const clone = JSON.parse(JSON.stringify(db || {}));
  if (clone.integrations?.googleDrive && typeof clone.integrations.googleDrive === "object") {
    delete clone.integrations.googleDrive.refreshToken;
    delete clone.integrations.googleDrive.refreshTokenEncrypted;
  }
  return clone;
}
