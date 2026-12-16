import { OPENCODE_VERSION } from "../constants.js";
import {
  addOrigin,
  ensureHelperConfig,
  saveHelperConfig,
  writeOpencodeConfig,
} from "../config.js";
import { installEngine } from "../engine.js";
import { createLogger } from "../logger.js";
import {
  ensureDataDirs,
  ensureWorkspaceDirs,
  resolvePaths,
} from "../paths.js";
import { installPython, writeExtractScript } from "../python.js";
import { writeMulaiBat, writeWorkspaceGuide } from "../workspace.js";

export interface SetupOptions {
  origin?: string;
  skipPython?: boolean;
  force?: boolean;
}

export async function runSetup(options: SetupOptions = {}): Promise<void> {
  const paths = resolvePaths();
  const log = createLogger(paths, { console: true, file: true });

  console.log("");
  console.log("Nalar — persiapan sekali saja");
  console.log("==============================");
  console.log(`Folder data    : ${paths.dataDir}`);
  console.log(`Folder kerja   : ${paths.workspaceDir}`);
  console.log("");

  ensureDataDirs(paths);
  ensureWorkspaceDirs(paths);

  const { config, created } = ensureHelperConfig(paths);
  let nextConfig = config;
  if (options.origin) {
    const result = addOrigin(nextConfig, options.origin);
    nextConfig = result.config;
    saveHelperConfig(paths, nextConfig);
    log.info(
      result.added
        ? `Alamat situs diizinkan: ${result.origin}`
        : `Alamat situs sudah diizinkan: ${result.origin}`,
    );
  }
  if (created) log.info("Password Nalar acak sudah dibuat dan disimpan di laptop ini.");

  writeOpencodeConfig(paths);
  log.info(`Konfigurasi empat mode Nalar ditulis ke ${paths.opencodeConfigPath}`);

  writeExtractScript(paths);
  writeWorkspaceGuide(paths);
  const mulaiBat = writeMulaiBat(paths);
  if (mulaiBat) log.info(`Pintasan satu klik dibuat: ${mulaiBat}`);

  const engine = await installEngine(paths, { force: options.force, log });
  log.info(
    engine.downloaded
      ? `OpenCode ${engine.version} selesai dipasang.`
      : `OpenCode ${engine.version} sudah terpasang.`,
  );

  if (options.skipPython) {
    log.warn("Pemasangan Python portabel dilewati (--skip-python). Mode Olah Data belum siap.");
  } else {
    await installPython(paths, { force: options.force, log });
  }

  writeOpencodeConfig(paths);

  console.log("");
  console.log("Persiapan selesai.");
  console.log("------------------");
  console.log(`Password Nalar : ${nextConfig.password}`);
  console.log(`Folder kerja   : ${paths.workspaceDir}`);
  console.log("");
  if (nextConfig.allowedOrigins.length > 0) {
    console.log("Alamat situs yang diizinkan:");
    for (const origin of nextConfig.allowedOrigins) console.log(`  - ${origin}`);
  } else {
    console.log("Alamat situs web Nalar belum diizinkan.");
    console.log("Setelah web ter-deploy di Vercel, jalankan:");
    console.log("  nalar-helper allow https://alamat-nalar.vercel.app");
  }
  console.log("");
  console.log("Langkah berikutnya:");
  if (nextConfig.allowedOrigins.length === 0) {
    console.log("  1. Izinkan alamat web Nalar:  nalar-helper allow https://alamat-nalar.vercel.app");
    console.log(`  2. Mulai Nalar: klik dua kali ${mulaiBat ?? "mulai.bat"} (atau: nalar-helper start)`);
  } else {
    console.log(`  1. Mulai Nalar: klik dua kali ${mulaiBat ?? "mulai.bat"} (atau: nalar-helper start)`);
  }
  console.log("  2. Buka web Nalar di Chrome/Edge, lalu masukkan password di atas.");
  console.log("  3. Uji koneksi di halaman /stage0 bila baru pertama kali.");
  console.log("");
  console.log(`Versi OpenCode yang terkunci: ${OPENCODE_VERSION} (terisolasi dari OpenCode lain).`);
  console.log("");
}
