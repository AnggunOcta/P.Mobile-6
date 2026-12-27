import { Category, RentalItem } from "./types";

export const categories: Category[] = [
  {
    id: "elektronik",
    name: "Elektronik & Gadget",
    shortName: "Gadget",
    icon: "camera",
    color: "#ffffff",
    bg: "#6366f1",
  },
  {
    id: "fashion",
    name: "Pakaian & Fashion",
    shortName: "Fashion",
    icon: "hanger",
    color: "#5b21b6",
    bg: "#ede9fe",
  },
  {
    id: "outdoor",
    name: "Outdoor & Camping",
    shortName: "Outdoor",
    icon: "tent",
    color: "#166534",
    bg: "#dcfce7",
  },
  {
    id: "aksesoris",
    name: "Aksesoris & Properti",
    shortName: "Aksesoris",
    icon: "diamond-stone",
    color: "#9a3412",
    bg: "#ffedd5",
  },
  {
    id: "acara",
    name: "Peralatan Acara",
    shortName: "Acara",
    icon: "party-popper",
    color: "#1e40af",
    bg: "#dbeafe",
  },
];

export interface PartnerStore {
  email: string;
  name: string;
  area: string;
  district: string;
  city: string;
  province: string;
  address: string;
  latitude: number;
  longitude: number;
}

// 6 Toko Sewa Asli yang terdaftar di Google Maps wilayah Lowokwaru / Malang
export const PARTNER_STORES: Record<string, PartnerStore> = {
  swandudes: {
    email: "swandudes.camera@sewakuy.id",
    name: "Swandudes Camera Rental Malang",
    area: "Soekarno Hatta",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Swandudes Camera Rental, Perumahan Griya Shanta, Jl. Soekarno Hatta No.305, Mojolangu, Lowokwaru, Kota Malang",
    latitude: -7.9446,
    longitude: 112.6168,
  },
  bhinneka: {
    email: "bhinneka.outdoor@sewakuy.id",
    name: "Bhinneka Outdoor Malang",
    area: "Merjosari",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Bhinneka Outdoor, Jl. Joyo Raharjo No.113, Merjosari, Lowokwaru, Kota Malang",
    latitude: -7.9462,
    longitude: 112.5964,
  },
  parvati: {
    email: "parvati.attire@sewakuy.id",
    name: "Parvati Attire - Sewa Kebaya Malang",
    area: "Tlogomas",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Parvati Attire - Sewa Kebaya Malang, Jl. Tlogo Sari No.36A, Tlogomas, Lowokwaru, Kota Malang",
    latitude: -7.9296,
    longitude: 112.6012,
  },
  ewardrobe: {
    email: "ewardrobe.malang@sewakuy.id",
    name: "Ewardrobe Malang (Kebaya & Jas)",
    area: "Tulusrejo",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Ewardrobe Malang, Jl. Bantaran Indah Blok B No.15, Tulusrejo, Lowokwaru, Kota Malang",
    latitude: -7.9498,
    longitude: 112.6288,
  },
  softmedia: {
    email: "softmedia.malang@sewakuy.id",
    name: "Softmedia Rental Multimedia Malang",
    area: "Merjosari",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Softmedia Multimedia & Event, Jl. Mertojoyo Selatan III No.11, Merjosari, Lowokwaru, Kota Malang",
    latitude: -7.9475,
    longitude: 112.6031,
  },
  perkap: {
    email: "perkap.malang@sewakuy.id",
    name: "Perkap.com Malang (HT & Event)",
    area: "Lowokwaru",
    district: "Lowokwaru",
    city: "Malang",
    province: "Jawa Timur",
    address:
      "Perkap.com Malang, Jl. Kembang Kertas No.24, Kec. Lowokwaru, Kota Malang",
    latitude: -7.9421,
    longitude: 112.6179,
  },
};

function withStore(
  store: PartnerStore,
  item: Omit<
    RentalItem,
    | "storeName"
    | "storeEmail"
    | "area"
    | "district"
    | "city"
    | "province"
    | "address"
    | "latitude"
    | "longitude"
  > &
    Partial<
      Pick<
        RentalItem,
        "area" | "district" | "city" | "province" | "address" | "latitude" | "longitude"
      >
    >
): RentalItem {
  return {
    ...item,
    storeName: store.name,
    storeEmail: store.email,
    area: item.area ?? store.area,
    district: item.district ?? store.district,
    city: item.city ?? store.city,
    province: item.province ?? store.province,
    address: item.address ?? store.address,
    latitude: item.latitude ?? store.latitude,
    longitude: item.longitude ?? store.longitude,
  };
}

export const items: RentalItem[] = [
  // ===== Elektronik & Gadget (7) =====
  withStore(PARTNER_STORES.swandudes, {
    id: "e1",
    name: "Kamera Sony A7 III",
    categoryId: "elektronik",
    browseCategoryId: "kamera",
    pricePerDay: 150000,
    rating: 4.9,
    distanceKm: 1.2,
    imageSeed: "sony-a7",
    imageUrl:
      "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.swandudes, {
    id: "e2",
    name: "Lensa Canon 24-70mm f/2.8",
    categoryId: "elektronik",
    browseCategoryId: "kamera",
    pricePerDay: 90000,
    rating: 4.8,
    distanceKm: 1.4,
    imageSeed: "canon-lens",
    imageUrl:
      "https://images.unsplash.com/photo-1579100388606-c6353ee68bd9?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.swandudes, {
    id: "e3",
    name: "Drone DJI Mini 3 Pro",
    categoryId: "elektronik",
    browseCategoryId: "kamera",
    pricePerDay: 200000,
    rating: 4.9,
    distanceKm: 1.5,
    imageSeed: "dji-drone",
    imageUrl:
      "https://images.unsplash.com/photo-1525065747067-8d26d5ce3eac?auto=format&fit=crop&w=800&q=80",
    badge: "Instant Book",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "e4",
    name: "MacBook Pro M2",
    categoryId: "elektronik",
    browseCategoryId: "elektronik",
    pricePerDay: 120000,
    rating: 4.8,
    distanceKm: 0.9,
    imageSeed: "macbook",
    imageUrl:
      "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "e5",
    name: "Proyektor Epson Full HD",
    categoryId: "elektronik",
    browseCategoryId: "elektronik",
    pricePerDay: 75000,
    rating: 4.8,
    distanceKm: 1.1,
    imageSeed: "projector",
    imageUrl:
      "https://images.unsplash.com/photo-1530020722985-452e278c5114?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "e6",
    name: "iPhone 15 Pro",
    categoryId: "elektronik",
    browseCategoryId: "elektronik",
    pricePerDay: 110000,
    rating: 4.8,
    distanceKm: 1.2,
    imageSeed: "iphone15",
    imageUrl:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "e7",
    name: "Sound System Portable",
    categoryId: "elektronik",
    browseCategoryId: "acara",
    pricePerDay: 150000,
    rating: 4.7,
    distanceKm: 1.3,
    imageSeed: "soundsystem",
    imageUrl:
      "https://images.unsplash.com/photo-1589003077984-894e133dabab?auto=format&fit=crop&w=800&q=80",
  }),

  // ===== Pakaian & Fashion (5) =====
  withStore(PARTNER_STORES.ewardrobe, {
    id: "f1",
    name: "Jas Formal Pria",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 60000,
    rating: 4.8,
    distanceKm: 1.5,
    imageSeed: "suit",
    imageUrl:
      "https://images.unsplash.com/photo-1546572797-e8c933a75a1f?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.parvati, {
    id: "f2",
    name: "Gaun Pesta Satin",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 85000,
    rating: 4.9,
    distanceKm: 0.7,
    imageSeed: "partydress",
    imageUrl:
      "https://images.unsplash.com/photo-1562089986-351a496deb5d?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.parvati, {
    id: "f3",
    name: "Baju Adat Jawa Set",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 100000,
    rating: 4.9,
    distanceKm: 0.8,
    imageSeed: "batikjawa",
    imageUrl:
      "https://images.unsplash.com/photo-1776227678427-c9b50194295b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.ewardrobe, {
    id: "f4",
    name: "Kostum Cosplay",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 50000,
    rating: 4.6,
    distanceKm: 1.8,
    imageSeed: "cosplay",
    imageUrl:
      "https://images.unsplash.com/photo-1776227678427-c9b50194295b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.parvati, {
    id: "f5",
    name: "Gaun Pengantin",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 350000,
    rating: 5.0,
    distanceKm: 0.9,
    imageSeed: "weddingdress",
    imageUrl:
      "https://images.unsplash.com/photo-1632920660167-06ab5eb20dc4?auto=format&fit=crop&w=800&q=80",
    badge: "Superhost",
  }),

  // ===== Outdoor & Camping (5) =====
  withStore(PARTNER_STORES.bhinneka, {
    id: "o1",
    name: "Tenda Dome 4 Orang",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 45000,
    rating: 4.9,
    distanceKm: 0.8,
    imageSeed: "tent",
    imageUrl:
      "https://images.unsplash.com/photo-1532876924456-d6460f2f56a7?auto=format&fit=crop&w=800&q=80",
    badge: "Instant Book",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "o2",
    name: "Sleeping Bag",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 20000,
    rating: 4.7,
    distanceKm: 0.9,
    imageSeed: "sleepingbag",
    imageUrl:
      "https://images.unsplash.com/photo-1749069557239-62fd97bf379e?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "o3",
    name: "Carrier 60L",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 35000,
    rating: 4.8,
    distanceKm: 1.0,
    imageSeed: "carrier",
    imageUrl:
      "https://images.unsplash.com/photo-1592388748465-8c4dca8dd703?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "o4",
    name: "Kompor Portable",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 15000,
    rating: 4.7,
    distanceKm: 1.0,
    imageSeed: "stove",
    imageUrl:
      "https://images.unsplash.com/photo-1663707333259-6c2175c89a4e?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "o5",
    name: "Matras Gulung",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 10000,
    rating: 4.6,
    distanceKm: 1.1,
    imageSeed: "matras",
    imageUrl:
      "https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?auto=format&fit=crop&w=800&q=80",
  }),

  // ===== Aksesoris & Properti (3) =====
  withStore(PARTNER_STORES.parvati, {
    id: "a1",
    name: "Perhiasan Adat Minang",
    categoryId: "aksesoris",
    pricePerDay: 120000,
    rating: 4.9,
    distanceKm: 0.8,
    imageSeed: "minang",
    imageUrl:
      "https://images.unsplash.com/photo-1632920660167-06ab5eb20dc4?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.ewardrobe, {
    id: "a2",
    name: "Properti Tari",
    categoryId: "aksesoris",
    pricePerDay: 30000,
    rating: 4.7,
    distanceKm: 1.7,
    imageSeed: "tari",
    imageUrl:
      "https://images.unsplash.com/photo-1776227678427-c9b50194295b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.swandudes, {
    id: "a3",
    name: "Perlengkapan Studio Foto",
    categoryId: "aksesoris",
    browseCategoryId: "kamera",
    pricePerDay: 175000,
    rating: 4.9,
    distanceKm: 1.3,
    imageSeed: "studio",
    imageUrl:
      "https://images.unsplash.com/photo-1516724562728-afc824a36e84?auto=format&fit=crop&w=800&q=80",
  }),

  // ===== Peralatan Acara (5) =====
  withStore(PARTNER_STORES.perkap, {
    id: "p1",
    name: "Meja & Kursi (Set)",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 25000,
    rating: 4.7,
    distanceKm: 1.3,
    imageSeed: "chairs",
    imageUrl:
      "https://images.unsplash.com/photo-1727931301188-55b23fa9672e?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "p2",
    name: "Tenda Hajatan",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 250000,
    rating: 4.8,
    distanceKm: 1.4,
    imageSeed: "hajatan",
    imageUrl:
      "https://images.unsplash.com/photo-1675376616537-c8aa9ddc9977?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "p3",
    name: "Dekorasi Pelaminan",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 1500000,
    rating: 4.9,
    distanceKm: 1.6,
    imageSeed: "pelaminan",
    imageUrl:
      "https://images.unsplash.com/photo-1670529776180-60e4132ab90c?auto=format&fit=crop&w=800&q=80",
    badge: "Superhost",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "p4",
    name: "Lampu LED Panggung",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 80000,
    rating: 4.7,
    distanceKm: 1.4,
    imageSeed: "ledlight",
    imageUrl:
      "https://plus.unsplash.com/premium_photo-1683219367985-b59ec6e32e5b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "p5",
    name: "HT (Handy Talky)",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 10000,
    rating: 4.8,
    distanceKm: 1.2,
    imageSeed: "walkie",
    imageUrl:
      "https://images.unsplash.com/photo-1692198552910-ccaa39a6aba4?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),

  // ===== Wilayah Malang, Jawa Timur (18) =====
  withStore(PARTNER_STORES.swandudes, {
    id: "m1",
    name: "Canon EOS M50 Mark II",
    categoryId: "elektronik",
    browseCategoryId: "kamera",
    pricePerDay: 135000,
    rating: 4.9,
    imageSeed: "canon-m50-mlg",
    imageUrl:
      "https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "m2",
    name: "Apple MacBook Pro 14 Inch",
    categoryId: "elektronik",
    browseCategoryId: "elektronik",
    pricePerDay: 220000,
    rating: 4.9,
    imageSeed: "macbook-dinoyo",
    imageUrl:
      "https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=800&q=80",
    badge: "Instant Book",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "m3",
    name: "Tenda Eiger Ultralight 2P",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 55000,
    rating: 4.8,
    imageSeed: "tenda-sumbersari",
    imageUrl:
      "https://images.unsplash.com/photo-1532876924456-d6460f2f56a7?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "m4",
    name: "Proyektor Mini Xiaomi Smart",
    categoryId: "elektronik",
    browseCategoryId: "elektronik",
    pricePerDay: 85000,
    rating: 4.8,
    imageSeed: "projector-klojen",
    imageUrl:
      "https://images.unsplash.com/photo-1569189830976-c86a2dfed895?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.parvati, {
    id: "m5",
    name: "Kebaya Modern & Beskap Jawa",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 110000,
    rating: 4.9,
    imageSeed: "kebaya-rampal",
    imageUrl:
      "https://images.unsplash.com/photo-1562089986-351a496deb5d?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m6",
    name: "Vacuum Cleaner Basah & Kering",
    categoryId: "aksesoris",
    browseCategoryId: "perkakas",
    pricePerDay: 65000,
    rating: 4.7,
    imageSeed: "vacuum-klojen",
    imageUrl:
      "https://images.unsplash.com/photo-1569683795645-b62e50fbf103?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "m7",
    name: "Speaker Aktif Bluetooth Party",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 95000,
    rating: 4.8,
    imageSeed: "speaker-arjosari",
    imageUrl:
      "https://images.unsplash.com/photo-1542193810-9007c21cd37e?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m8",
    name: "Set Alat Masak & Kompor Induksi",
    categoryId: "aksesoris",
    browseCategoryId: "acara",
    pricePerDay: 45000,
    rating: 4.6,
    imageSeed: "kompor-purwodadi",
    imageUrl:
      "https://images.unsplash.com/photo-1588279102658-4230e1c4fb1e?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.ewardrobe, {
    id: "m9",
    name: "Jas Tuxedo Slim Fit",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 90000,
    rating: 4.9,
    imageSeed: "tuxedo-arjosari",
    imageUrl:
      "https://images.unsplash.com/photo-1695857596080-a15b7d35c35b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m10",
    name: "Paket Tenda Pesta & Kursi Lipat",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 275000,
    rating: 4.8,
    imageSeed: "tenda-gadang",
    imageUrl:
      "https://images.unsplash.com/photo-1675376616537-c8aa9ddc9977?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m11",
    name: "Mesin Cuci Portable 2 Tabung",
    categoryId: "aksesoris",
    browseCategoryId: "perkakas",
    pricePerDay: 50000,
    rating: 4.6,
    imageSeed: "mesincuci-sukun",
    imageUrl:
      "https://images.unsplash.com/photo-1617741679940-1477d98551f9?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "m12",
    name: "Kompor Camping & Nesting Set",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 30000,
    rating: 4.8,
    imageSeed: "camping-gadang",
    imageUrl:
      "https://images.unsplash.com/photo-1600332261490-48d40ff218f1?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.softmedia, {
    id: "m13",
    name: "PlayStation 5 + 2 Stik DualSense",
    categoryId: "elektronik",
    browseCategoryId: "hiburan",
    pricePerDay: 125000,
    rating: 4.9,
    imageSeed: "ps5-sawojajar",
    imageUrl:
      "https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=800&q=80",
    badge: "Superhost",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m14",
    name: "Set Dekorasi Lamaran Minimalis",
    categoryId: "acara",
    browseCategoryId: "acara",
    pricePerDay: 450000,
    rating: 4.9,
    imageSeed: "dekor-madyopuro",
    imageUrl:
      "https://images.unsplash.com/photo-1670529776180-60e4132ab90c?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.perkap, {
    id: "m15",
    name: "Steam Iron & Setrika Uap Berdiri",
    categoryId: "aksesoris",
    browseCategoryId: "perkakas",
    pricePerDay: 40000,
    rating: 4.7,
    imageSeed: "steamer-sawojajar",
    imageUrl:
      "https://images.unsplash.com/photo-1633680889715-2c9752bf0840?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.bhinneka, {
    id: "m16",
    name: "Carrier Osprey 65L & Trekking Pole",
    categoryId: "outdoor",
    browseCategoryId: "outdoor",
    pricePerDay: 60000,
    rating: 4.9,
    imageSeed: "carrier-mulyoagung",
    imageUrl:
      "https://images.unsplash.com/photo-1592388748465-8c4dca8dd703?auto=format&fit=crop&w=800&q=80",
    badge: "Terverifikasi",
  }),
  withStore(PARTNER_STORES.ewardrobe, {
    id: "m17",
    name: "Kostum Adat Nusantara Anak & Dewasa",
    categoryId: "fashion",
    browseCategoryId: "fashion",
    pricePerDay: 75000,
    rating: 4.8,
    imageSeed: "kostum-landungsari",
    imageUrl:
      "https://images.unsplash.com/photo-1776227678427-c9b50194295b?auto=format&fit=crop&w=800&q=80",
  }),
  withStore(PARTNER_STORES.swandudes, {
    id: "m18",
    name: "Drone DJI Mini 4 Pro Combo",
    categoryId: "elektronik",
    browseCategoryId: "kamera",
    pricePerDay: 240000,
    rating: 5.0,
    imageSeed: "drone-landungsari",
    imageUrl:
      "https://images.unsplash.com/photo-1532989029401-439615f3d4b4?auto=format&fit=crop&w=800&q=80",
    badge: "Instant Book",
  }),
];

// normal function
export const formatRupiah = (value: number): string =>
  "Rp " + value.toLocaleString("id-ID");

export const formatDistance = (km: number): string =>
  km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;

export const getCategory = (id: string): Category | undefined =>
  categories.find((c) => c.id === id);
