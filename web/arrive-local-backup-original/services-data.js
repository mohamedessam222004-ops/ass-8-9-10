// Stations and fares for every service. Edit here if stations or prices change.
// A fare zone's "max" counts the start and end station.
(() => {
  const count = (a, b) => Math.abs(a - b) + 1;
  const zoneFare = zones => (a, b) => zones.find(z => count(a, b) <= z.max).fare;
  const make = cfg => Object.assign({ currency: 'EGP', maxPassengers: 5, validHours: 24, typeLabel: null }, cfg);
  const single = (stations, fare) => [{ key: 'standard', name: 'Standard', stations, fare }];

  // ---------------- TRAINS (Egyptian National Railways) ----------------
  const TRAIN_STATIONS = ["Cairo (Ramses)", "Giza", "Qalyub", "Benha", "Tanta", "Kafr El-Sheikh", "Damanhour", "Alexandria (Sidi Gaber)", "Alexandria (Misr)", "Abu Qir", "Mansoura", "Damietta", "Zagazig", "Ismailia", "Port Said", "Suez", "Beni Suef", "Fayoum", "Minya", "Mallawi", "Assiut", "Sohag", "Girga", "Qena", "Luxor", "Edfu", "Kom Ombo", "Aswan", "Marsa Matrouh"];
  // corridor + approximate rail km from Cairo; used only to ESTIMATE fares between stations
  const KM = {
    'Cairo (Ramses)': ['hub', 0], 'Giza': ['upper', 9], 'Qalyub': ['alex', 15], 'Benha': ['alex', 48], 'Tanta': ['alex', 92],
    'Kafr El-Sheikh': ['alex', 127], 'Damanhour': ['alex', 162], 'Alexandria (Sidi Gaber)': ['alex', 205], 'Alexandria (Misr)': ['alex', 208], 'Abu Qir': ['alex', 230],
    'Mansoura': ['delta', 130], 'Damietta': ['delta', 190], 'Zagazig': ['canal', 80], 'Ismailia': ['canal', 150], 'Port Said': ['canal', 245], 'Suez': ['suez', 134],
    'Beni Suef': ['upper', 123], 'Fayoum': ['fayoum', 110], 'Minya': ['upper', 245], 'Mallawi': ['upper', 280], 'Assiut': ['upper', 375], 'Sohag': ['upper', 470],
    'Girga': ['upper', 510], 'Qena': ['upper', 600], 'Luxor': ['upper', 670], 'Edfu': ['upper', 770], 'Kom Ombo': ['upper', 835], 'Aswan': ['upper', 879], 'Marsa Matrouh': ['matrouh', 540],
  };
  const kmBetween = (a, b) => {
    const [ca, ka] = KM[a], [cb, kb] = KM[b];
    return ca === 'hub' || cb === 'hub' || ca === cb ? Math.abs(ka - kb) : ka + kb; // other corridors go via Cairo
  };
  // Published First / Second class A/C fares (EGP) after the March 2026 increase
  const KNOWN = { 'Cairo (Ramses)|Aswan': [490, 320], 'Cairo (Ramses)|Luxor': [410, 290], 'Cairo (Ramses)|Qena': [390, 260], 'Cairo (Ramses)|Sohag': [330, 230],
    'Cairo (Ramses)|Assiut': [290, 210], 'Cairo (Ramses)|Minya': [230, 170], 'Cairo (Ramses)|Alexandria': [220, 170], 'Cairo (Ramses)|Beni Suef': [150, 120], 'Alexandria|Aswan': [630, 430] };
  const city = n => n.startsWith('Alexandria') ? 'Alexandria' : n;
  const known = (a, b) => KNOWN[city(a) + '|' + city(b)] || KNOWN[city(b) + '|' + city(a)];
  const round5 = n => Math.max(5, Math.round(n / 5) * 5);
  const firstEstimate = (a, b) => Math.max(10, Math.round(8.28 * Math.pow(kmBetween(a, b), 0.6) / 10) * 10);
  // category -> how its fare is worked out (multipliers are ESTIMATES - replace with the official price list)
  const CATS = { talgo: 1.3, vip: 1.15, first: 1, second: 0.72, improved: 0.45, third: 0.3 };
  const trainType = (key, name) => ({
    key, name, stations: TRAIN_STATIONS,
    fare(i, j) {
      const a = TRAIN_STATIONS[i], b = TRAIN_STATIONS[j], k = known(a, b);
      if (key === 'first' && k) return k[0];
      if (key === 'second' && k) return k[1];
      return round5(firstEstimate(a, b) * CATS[key]);
    },
    estimated(i, j) { return !((key === 'first' || key === 'second') && known(TRAIN_STATIONS[i], TRAIN_STATIONS[j])); },
  });

  const SERVICES = {
    monorail: make({ key: 'monorail', name: 'Monorail', fullName: 'East Nile Monorail', icon: '🚝', idPrefix: 'MR',
      types: single(["Cairo Stadium", "Hisham Barakat", "Al-Azhar University", "Seventh District", "Field Marshal Ahmed Ismail", "Jihan El-Sadat", "El-Masher Tantawi", "One Ninety", "Air Force Hospital", "El-Narges", "El-Mostathmereen", "El-Lotus", "Golden Square", "Beit El-Watan", "Al-Fattah Al-Aleem Mosque", "R1 District", "R2 District", "Finance & Business District", "City of Arts & Culture", "Government District", "Masr Mosque", "Justice City"],
        zoneFare([{ max: 5, fare: 20 }, { max: 10, fare: 40 }, { max: 15, fare: 55 }, { max: 22, fare: 80 }])) }), // Ministry of Transport, May 2026
    metro: make({ key: 'metro', name: 'Metro', fullName: 'Cairo Metro – Line 1 (Helwan – New El-Marg)', icon: '🚇', idPrefix: 'MT',
      types: single(["Helwan", "Ain Helwan", "Helwan University", "Wadi Hof", "Hadayek Helwan", "El-Maasara", "Tora El-Asmant", "Kozzika", "Tora El-Balad", "Sakanat Maadi", "Maadi", "Hadayek Maadi", "Dar El-Salam", "El-Zahraa", "Mar Girgis", "El-Malek El-Saleh", "Al-Sayeda Zeinab", "Saad Zaghloul", "Sadat", "Nasser", "Orabi", "Al-Shohadaa", "Ghamra", "El-Demerdash", "Manshiet El-Sadr", "Kobri El-Qobba", "Hammamat El-Qobba", "Saray El-Qobba", "Hadayek El-Zaitoun", "Helmeyet El-Zaitoun", "El-Matareyya", "Ain Shams", "Ezbet El-Nakhl", "El-Marg", "New El-Marg"],
        zoneFare([{ max: 9, fare: 10 }, { max: 16, fare: 12 }, { max: 23, fare: 15 }, { max: 39, fare: 20 }])) }), // fares since 27 March 2026
    train: make({ key: 'train', name: 'Train', fullName: 'Egyptian National Railways', icon: '🚆', idPrefix: 'TR', typeLabel: 'Train category',
      types: [trainType('talgo', "Talgo"), trainType('vip', "VIP"), trainType('first', "First Class A/C"), trainType('second', "Second Class A/C"), trainType('improved', "Improved (Tahseen)"), trainType('third', "Third Class (Ordinary)")] }),
    bus: make({ key: 'bus', name: 'Bus', fullName: 'Cairo BRT and public buses', icon: '🚌', idPrefix: 'BS', typeLabel: 'Bus type',
      types: [
        { key: 'brt', name: 'BRT – Ring Road (electric)', stations: ["Alexandria Agricultural Road", "Colonel Ahmed Abdel-Rahim", "Shubra / Benha", "Bahtim", "Mostorod", "El-Khosous", "El-Marg", "El-Qalag", "Zakat Foundation", "Lt. Gen. Ibrahim Orabi", "El-Salam", "Adly Mansour", "Suez Road", "Police Academy"],
          fare: (a, b) => { const s = Math.abs(a - b); return s <= 4 ? 5 : s <= 9 ? 10 : 15; } }, // reported BRT fare tiers by number of stops
        { key: 'public', name: 'Public Bus (CTA)', stations: ["Tahrir Square", "Ramses Station", "Abdel Moneim Riad Terminal", "Ataba", "Sayeda Zeinab", "Giza Square", "Dokki", "Mohandessin", "Cairo University", "Faisal", "Haram", "Imbaba", "Fustat", "Maadi", "Helwan", "Nasr City", "Heliopolis", "Abbassia", "Cairo Airport", "Ain Shams", "El-Marg", "Shubra El-Kheima", "New Cairo (5th Settlement)", "6th of October City"],
          fare: () => 10, estimated: () => true }, // flat estimate: real fares vary by line and distance
      ] }),
  };
  window.SERVICES = SERVICES;
  window.getService = key => SERVICES[key] || SERVICES.monorail;
})();
