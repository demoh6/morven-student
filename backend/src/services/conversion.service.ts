import { execFile } from "child_process";
import path from "path";
import fs from "fs-extra";
import os from "os";
import { pathToFileURL } from "url";

const LIBREOFFICE_PATH =
  process.env.LIBREOFFICE_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files\\LibreOffice\\program\\soffice.exe"
    : "soffice");
const OUTPUT_DIR = path.resolve(__dirname, "..", "output");

export class ConversionService {
  static async convertDocxBufferToPdf(bytes: Uint8Array): Promise<Buffer> {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "morven-portfolio-docx-"));
    const inputPath = path.join(workDir, "source.docx");
    const outputPath = path.join(workDir, "source.pdf");
    try {
      await fs.writeFile(inputPath, bytes);
      await new Promise<void>((resolve, reject) => {
        execFile(
          LIBREOFFICE_PATH,
          ["--headless", `-env:UserInstallation=${pathToFileURL(path.join(workDir, "lo-profile")).toString()}`, "--convert-to", "pdf", "--outdir", workDir, inputPath],
          { timeout: 60000, maxBuffer: 10 * 1024 * 1024 },
          (error, _stdout, stderr) => error ? reject(new Error(`LibreOffice conversion failed: ${error.message}${stderr ? "\n" + stderr : ""}`)) : resolve(),
        );
      });
      return await fs.readFile(outputPath);
    } finally {
      await fs.remove(workDir);
    }
  }

  static async convertToPdf(inputPath: string): Promise<string> {
    const fileName = path.basename(inputPath, path.extname(inputPath));
    const outputPdf = path.join(OUTPUT_DIR, `${fileName}.pdf`);

    await fs.ensureDir(OUTPUT_DIR);


    const fileExists = await fs.pathExists(inputPath);
    if (!fileExists) {
      throw new Error(`Input file not found: ${inputPath}`);
    }

    return new Promise<string>((resolve, reject) => {
      // Isolate the LibreOffice profile per conversion to avoid
      // profile-lock failures under concurrent requests in containers.
      const userInstallation = `-env:UserInstallation=file:///tmp/morven-lo-${Date.now()}`;

      const args = [
        "--headless",
        userInstallation,
        "--convert-to",
        "pdf",
        "--outdir",
        OUTPUT_DIR,
        inputPath,
      ];

      execFile(
        LIBREOFFICE_PATH,
        args,
        { timeout: 60000, maxBuffer: 10 * 1024 * 1024 },
        async (error, _stdout, stderr) => {
          if (error) {
            reject(
              new Error(
                `LibreOffice conversion failed: ${error.message}${stderr ? "\n" + stderr : ""}`
              )
            );
            return;
          }

          const generated = await fs.pathExists(outputPdf);
          if (!generated) {
            reject(
              new Error(
                `Conversion finished but PDF not found at ${outputPdf}. The document may be unsupported.`
              )
            );
            return;
          }

          resolve(outputPdf);
        }
      );
    });
  }
}
