import { resolveSrv, resolveTxt } from "node:dns/promises";
import { connect } from "node:tls";
import { atlasHost } from "../src/config/database.ts";

export async function checkAtlasNetwork() {
  let nodes: Awaited<ReturnType<typeof resolveSrv>>;
  try {
    nodes = await resolveSrv("_mongodb._tcp." + atlasHost);
    if (!nodes.length) throw new Error();
    console.log("DNS SRV Atlas đạt. Số node:", nodes.length);
  } catch {
    console.error(
      "DNS SRV thất bại. Xác minh trạng thái cluster và DNS của máy.",
    );
    return false;
  }
  try {
    await resolveTxt(atlasHost);
    console.log("DNS TXT Atlas đạt.");
  } catch {
    console.log("DNS TXT Atlas không xác minh được.");
  }
  const protocols = await Promise.all(
    nodes.map(
      ({ name, port }) =>
        new Promise<string | undefined>((resolve) => {
          const socket = connect({
            host: name,
            port,
            servername: name,
            rejectUnauthorized: true,
          });
          const done = (protocol?: string) => {
            socket.destroy();
            resolve(protocol);
          };
          socket.setTimeout(6000, () => done());
          socket.once("error", () => done());
          socket.once("secureConnect", () =>
            done(socket.getProtocol() ?? undefined),
          );
        }),
    ),
  );
  const reachable = protocols.filter(Boolean);
  if (!reachable.length) {
    console.error(
      "Không bắt tay TLS được với node Atlas. Kiểm tra IP Access List của dự án, cluster và firewall TCP 27017.",
    );
    return false;
  }
  console.log(
    `TLS xác thực chứng chỉ đạt: ${reachable.length}/${nodes.length} node (${[...new Set(reachable)].join(", ")}).`,
  );
  return true;
}

if (
  process.argv[1]?.replaceAll("\\", "/").endsWith("/scripts/atlas-network.ts")
) {
  if (!(await checkAtlasNetwork())) process.exitCode = 1;
}
