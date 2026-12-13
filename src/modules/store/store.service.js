import { readFileSync } from 'node:fs';
import { env } from '../../config/env.js';

const rawStoreInfo = JSON.parse(
  readFileSync(new URL('../../knowledge/store-info.json', import.meta.url), 'utf8')
);

export function getStoreInfo() {
  return {
    name: rawStoreInfo.name,
    tagline: rawStoreInfo.tagline,
    description: rawStoreInfo.description,
    address: rawStoreInfo.address,
    operating_hours: rawStoreInfo.operating_hours,
    email: rawStoreInfo.email,
    maps_url: rawStoreInfo.maps_url,
    latitude: rawStoreInfo.latitude,
    longitude: rawStoreInfo.longitude,
    whatsapp_number: env.OWNER_WHATSAPP_NUMBER || rawStoreInfo.whatsapp_number,
    payment_info: rawStoreInfo.payment_info,
    order_flow: rawStoreInfo.order_flow,
  };
}
