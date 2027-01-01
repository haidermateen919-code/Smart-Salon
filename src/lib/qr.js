import QRCode from 'qrcode';

/** Generate a QR data-URL for a salon join link (spec §2.3 Option B). */
export async function salonQrDataUrl(salonId) {
  const url = `${window.location.origin}/?salon=${salonId}&join=1`;
  return QRCode.toDataURL(url, { width: 420, margin: 2, color: { dark: '#12100d', light: '#ffffff' } });
}

export function salonJoinUrl(salonId) {
  return `${window.location.origin}/?salon=${salonId}&join=1`;
}
