/** Foto de perfil: recorta o centro, reduz para 256 px e regrava (o canvas não leva o EXIF). */
export const AVATAR_SIZE = 256;
export const AVATAR_MAX_BYTES = 512 * 1024;

export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side };
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));

/** Devolve a imagem pronta e a extensão (webp; jpeg onde o navegador não grava webp). */
export async function resizeAvatar(file: Blob): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    const { x, y, side } = centerSquare(image.width, image.height);
    context.drawImage(image, x, y, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    const webp = await toBlob(canvas, 'image/webp');
    if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp' };
    const jpeg = await toBlob(canvas, 'image/jpeg');
    if (!jpeg) throw new Error('imagem');
    return { blob: jpeg, ext: 'jpg' };
  } finally {
    image.close();
  }
}
