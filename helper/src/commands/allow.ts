import {
  addOrigin,
  loadHelperConfig,
  saveHelperConfig,
} from "../config.js";
import { NalarError } from "../errors.js";
import { resolvePaths } from "../paths.js";

export function runAllow(originArg?: string): void {
  const paths = resolvePaths();
  const config = loadHelperConfig(paths);
  if (!config) {
    throw new NalarError("Nalar belum disiapkan. Jalankan “nalar-helper setup” terlebih dahulu.");
  }

  if (!originArg) {
    console.log("Alamat situs yang diizinkan helper:");
    if (config.allowedOrigins.length === 0) {
      console.log("  (belum ada)");
      console.log("");
      console.log("Tambahkan dengan: nalar-helper allow https://alamat-nalar.vercel.app");
    } else {
      for (const origin of config.allowedOrigins) console.log(`  - ${origin}`);
      console.log("");
      console.log("Tambahkan alamat lain dengan: nalar-helper allow https://alamat-lain.vercel.app");
    }
    return;
  }

  const result = addOrigin(config, originArg);
  if (!result.added) {
    console.log(`Alamat situs sudah diizinkan: ${result.origin}`);
    return;
  }
  saveHelperConfig(paths, result.config);
  console.log(`Alamat situs diizinkan: ${result.origin}`);
  if (result.config.webUrl) {
    console.log(`Situs Nalar: ${result.config.webUrl}`);
  }
  console.log("");
  console.log("Daftar alamat yang diizinkan:");
  for (const origin of result.config.allowedOrigins) console.log(`  - ${origin}`);
  console.log("");
  console.log(
    "Penting: tutup jendela helper yang sedang berjalan, lalu mulai ulang (klik dua kali mulai.bat) agar izin baru berlaku.",
  );
}
