import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

// Local PC development binds to loopback. A phone must use the LAN address.
export async function mobileCaptureQr(pcUrl: URL, token: string) {
  let target: URL;
  if (process.env.MTECH_MOBILE_URL) {
    target = new URL(process.env.MTECH_MOBILE_URL);
  } else {
    target = new URL(pcUrl.origin);
    target.port = '5175';
    if (['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
      const interfaces = networkInterfaces();
      const address = [...interfaces.en0 ?? [], ...Object.values(interfaces).flat()]
        .find(entry => entry?.family === 'IPv4' && !entry.internal);
      if (!address) return null;
      target.hostname = address.address;
    }
  }
  target.hash = new URLSearchParams({ capture: token }).toString();
  return QRCode.toDataURL(target.href, { errorCorrectionLevel: 'H', margin: 4, width: 320,
    color: { dark: '#291844', light: '#ffffff' } });
}
