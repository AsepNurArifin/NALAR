#!/usr/bin/env node
import { Command } from "commander";

import { runAllow } from "./commands/allow.js";
import { runDoctor } from "./commands/doctor.js";
import { runLogin } from "./commands/login.js";
import { runSetup } from "./commands/setup.js";
import { runStart } from "./commands/start.js";
import { HELPER_VERSION } from "./constants.js";
import { NalarError, errorMessage } from "./errors.js";

function fail(error: unknown, prefix: string): never {
  if (error instanceof NalarError) {
    console.error(`\n✖ ${error.message}\n`);
  } else {
    console.error(`\n✖ ${prefix}: ${errorMessage(error)}\n`);
    if (process.env.NALAR_DEBUG === "1" && error instanceof Error && error.stack) {
      console.error(error.stack);
    }
  }
  process.exit(1);
}

async function main(): Promise<void> {
  const program = new Command();
  program
    .name("nalar-helper")
    .description(
      "Helper lokal Nalar: menyalakan OpenCode 1.19.6 terisolasi, menerima lampiran, dan menyiapkan Python portabel.",
    )
    .version(HELPER_VERSION, "-v, --version", "tampilkan versi helper")
    .helpOption("-h, --help", "tampilkan bantuan")
    .showHelpAfterError("(jalankan “nalar-helper --help” untuk melihat perintah yang tersedia)");

  program
    .command("setup")
    .description("persiapan sekali saja: folder, password, OpenCode 1.19.6, empat mode, Python portabel")
    .option(
      "--origin <url>",
      "alamat situs web Nalar yang diizinkan (mis. https://nalar-anda.vercel.app)",
    )
    .option("--skip-python", "lewati pemasangan Python portabel (mode Olah Data belum siap)")
    .option("--force", "pasang ulang OpenCode, uv, dan Python walau sudah ada")
    .action(async (options: { origin?: string; skipPython?: boolean; force?: boolean }) => {
      try {
        await runSetup(options);
      } catch (error) {
        fail(error, "Persiapan gagal");
      }
    });

  program
    .command("start")
    .description("nyalakan helper dan OpenCode terisolasi, lalu buka situs web Nalar")
    .option("--port <port>", "port helper (default 4097, otomatis pindah bila terpakai)")
    .option("--opencode-port <port>", "port OpenCode (default dipilih otomatis)")
    .option("--no-open", "jangan buka browser otomatis")
    .action(async (options: { port?: string; opencodePort?: string; open?: boolean }) => {
      try {
        await runStart(options);
      } catch (error) {
        fail(error, "Nalar gagal dimulai");
      }
    });

  program
    .command("allow")
    .description("izinkan alamat situs web Nalar (mis. domain Vercel); tanpa argumen menampilkan daftar")
    .argument("[origin]", "origin situs, contoh https://nalar-anda.vercel.app")
    .action((origin?: string) => {
      try {
        runAllow(origin);
      } catch (error) {
        fail(error, "Gagal mengatur alamat situs");
      }
    });

  program
    .command("doctor")
    .description("periksa kesehatan pemasangan Nalar dan tampilkan password")
    .option("--json", "tampilkan hasil pemeriksaan sebagai JSON")
    .action(async (options: { json?: boolean }) => {
      try {
        const code = await runDoctor(options);
        process.exitCode = code;
      } catch (error) {
        fail(error, "Pemeriksaan gagal");
      }
    });

  program
    .command("login")
    .description("tampilkan password dan status; --auth untuk login provider OpenCode (opsional)")
    .option("--auth", "jalankan login provider OpenCode secara interaktif")
    .option("--show", "hanya tampilkan password dan status")
    .action(async (options: { auth?: boolean; show?: boolean }) => {
      try {
        const code = await runLogin(options);
        process.exitCode = code;
      } catch (error) {
        fail(error, "Login gagal");
      }
    });

  await program.parseAsync(process.argv);
}

void main();
