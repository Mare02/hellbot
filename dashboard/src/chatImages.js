import { useRef, useState } from 'react';

export const MAX_IMAGES = 4;
// Four images of this size still fit in one request to every provider.
const MAX_IMAGE_BYTES = 700 * 1024;
const MAX_SIDE = 1568;
const SCALES = [1, 0.75, 0.5, 0.35];

async function encode(bitmap, type, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (type === 'image/jpeg') {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
}

const readDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// Shrinks large images, which also drops their camera and location data.
async function prepareImage(file) {
  const bitmap = await createImageBitmap(file);
  const fit = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  // PNG keeps sharp text and transparency, so it is tried first for PNG files.
  const attempts = [
    ...(file.type === 'image/png' ? [['image/png', 1]] : []),
    ...SCALES.map((scale) => ['image/jpeg', scale]),
  ];
  for (const [type, scale] of attempts) {
    const blob = await encode(bitmap, type, fit * scale);
    if (blob && blob.size <= MAX_IMAGE_BYTES) {
      const url = await readDataUrl(blob);
      return { key: crypto.randomUUID(), type, url, data: url.slice(url.indexOf(',') + 1) };
    }
  }
  throw new Error('This image is too large.');
}

export function useImageAttachments() {
  const [images, setImages] = useState([]);
  const [error, setError] = useState(null);
  // Images that are still being prepared count towards the limit.
  const pending = useRef(0);
  const [isPreparing, setIsPreparing] = useState(false);

  async function add(fileList) {
    const files = [...fileList].filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    const free = Math.max(0, MAX_IMAGES - images.length - pending.current);
    const accepted = files.slice(0, free);
    pending.current += accepted.length;
    setIsPreparing(pending.current > 0);
    setError(files.length > free ? `You can attach up to ${MAX_IMAGES} images.` : null);
    const results = await Promise.allSettled(accepted.map(prepareImage));
    const ready = results.filter(({ status }) => status === 'fulfilled').map(({ value }) => value);
    if (ready.length < accepted.length) setError('An image could not be read.');
    setImages((current) => [...current, ...ready]);
    pending.current -= accepted.length;
    setIsPreparing(pending.current > 0);
  }

  function remove(keys) {
    setError(null);
    setImages((current) => current.filter(({ key }) => !keys.includes(key)));
  }

  // Lets files be dropped anywhere on the chat.
  const dropTarget = {
    onDragOver(event) {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    },
    onDrop(event) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      add(event.dataTransfer.files);
    },
  };

  return { images, error, isPreparing, add, remove, dropTarget };
}
