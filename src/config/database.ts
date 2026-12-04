export const atlasHost = "crm.1mbnqn1.mongodb.net";
export const pilotDatabase = "merchant_crm_pilot";
export const demoDatabase = "merchant_crm_demo";
export const pilotWorkspace = "axio-local-pilot";

export function databaseConfig() {
  const raw = process.env.MONGODB_URI?.trim();
  const name = process.env.MONGODB_DATABASE?.trim() || pilotDatabase;
  if (!raw) throw new Error("Thiếu MONGODB_URI trong .env.local.");
  if (name !== pilotDatabase && name !== demoDatabase)
    throw new Error("MONGODB_DATABASE không nằm trong danh sách cho phép.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("MONGODB_URI không đúng định dạng.");
  }
  if (
    url.protocol !== "mongodb+srv:" ||
    url.host.toLowerCase() !== atlasHost ||
    url.pathname !== "/" + name
  )
    throw new Error(`Ứng dụng chỉ sử dụng Atlas CRM và database ${name}.`);
  if (!url.username || !url.password)
    throw new Error("URI Atlas cần thông tin database user.");
  for (const [key, value] of url.searchParams) {
    if (
      /^(tlsinsecure|tlsallowinvalidcertificates|tlsallowinvalidhostnames|sslvalidate|tlscafile|tlscertificatekeyfile|tlscertificatekeyfilepassword|directconnection)$/i.test(
        key,
      ) ||
      (/^(tls|ssl)$/i.test(key) && value.toLowerCase() !== "true")
    )
      throw new Error("Atlas yêu cầu TLS xác thực chứng chỉ và SRV discovery.");
  }
  return { uri: raw, name, atlas: true };
}
