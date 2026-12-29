/** What a person fills in for a customer offer. The rest comes from the design. */

export interface Seller {
  name: string;
  /** Phone, address or anything else to reach them. */
  contact: string;
  /** A small picture as a data address, or empty. */
  logo: string;
}

export interface Offer {
  customer: string;
  /** Asked price; null means the cost to build from the Money tool. */
  price: number | null;
  /** Days the offer stands. */
  days: number;
  note: string;
}

const textOf = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '');
const partsOf = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;

export function sellerFrom(saved: unknown): Seller {
  const v = partsOf(saved);
  const logo = textOf(v.logo, 400_000);
  return { name: textOf(v.name, 80), contact: textOf(v.contact, 200), logo: logo.startsWith('data:image/png;base64,') ? logo : '' };
}

export function offerFrom(saved: unknown): Offer {
  const v = partsOf(saved);
  return {
    customer: textOf(v.customer, 80),
    price: typeof v.price === 'number' && v.price > 0 && v.price <= 1e12 ? v.price : null,
    days: typeof v.days === 'number' && v.days >= 1 && v.days <= 365 ? Math.round(v.days) : 30,
    note: textOf(v.note, 600),
  };
}

const WIDE = 480;
const TALL = 200;

/** Makes a chosen picture small enough to keep. It never leaves this browser. */
export async function logoFrom(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const fit = Math.min(1, WIDE / (image.naturalWidth || WIDE), TALL / (image.naturalHeight || TALL));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || WIDE) * fit));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || TALL) * fit));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
