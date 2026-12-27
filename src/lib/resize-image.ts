/**
 * Diminui a imagem escolhida no celular antes de mandar (fotos de câmera têm vários MB).
 * square: corta um quadrado no meio (foto do jogador, sai JPG); senão cabe em size x size
 * mantendo a transparência (escudo, sai PNG).
 */
export async function resizeImage(file: File, size: number, square: boolean): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = square ? size / Math.min(bitmap.width, bitmap.height) : Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const w = square ? size : Math.round(bitmap.width * scale);
  const h = square ? size : Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  ctx.drawImage(bitmap, (w - dw) / 2, (h - dh) / 2, dw, dh);
  bitmap.close();
  const type = square ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("imagem"))), type, 0.85),
  );
  return new File([blob], square ? "foto.jpg" : "escudo.png", { type });
}

/** Troca o arquivo do campo pela versão diminuída (o formulário manda esse). */
export async function shrinkInput(input: HTMLInputElement, size: number, square: boolean): Promise<string | null> {
  const file = input.files?.[0];
  if (!file) return null;
  try {
    const small = await resizeImage(file, size, square);
    const dt = new DataTransfer();
    dt.items.add(small);
    input.files = dt.files;
    return URL.createObjectURL(small);
  } catch {
    input.value = "";
    return null;
  }
}
