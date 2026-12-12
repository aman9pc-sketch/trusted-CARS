export const SERVICE_CATEGORIES = [
  'General Car Service',
  'Engine Repair',
  'Brake Service',
  'AC Repair',
  'Battery Replacement',
  'Tyre Replacement',
  'Wheel Alignment',
  'Denting and Painting',
  'Washing and Detailing',
  'Oil Change',
  'Electrical Repairs',
  'Emergency Repairs',
] as const;

export const SUPPORTED_CITIES = [
  'Sambalpur',
  'Bhubaneswar',
  'Cuttack',
  'Rourkela',
] as const;

export const CITY_LOCALITIES: Record<string, string[]> = {
  Sambalpur: [
    'Ainthapali',
    'Budharaja',
    'Dhanupali',
    'Bareipali',
    'Modipara',
    'Khetrajpur',
    'Burla',
    'Hirakud',
  ],
  Bhubaneswar: ['Patia', 'Saheed Nagar', 'Khandagiri', 'Rasulgarh', 'Nayapalli'],
  Cuttack: ['Link Road', 'Badambadi', 'CDA Sector 6', 'Buxi Bazar'],
  Rourkela: ['Civil Township', 'Chhend Colony', 'Udit Nagar', 'Panposh'],
};

export const VEHICLE_MAKES_MODELS: Record<string, string[]> = {
  'Maruti Suzuki': ['Swift', 'Baleno', 'WagonR', 'Dzire', 'Brezza', 'Ertiga', 'Alto K10'],
  Hyundai: ['i20', 'Grand i10 Nios', 'Creta', 'Venue', 'Verna', 'Aura'],
  Tata: ['Nexon', 'Punch', 'Altroz', 'Tiago', 'Harrier', 'Safari'],
  Mahindra: ['XUV 3XO', 'Scorpio-N', 'XUV700', 'Thar', 'Bolero'],
  Honda: ['City', 'Amaze', 'Elevate'],
  Toyota: ['Innova Crysta', 'Glanza', 'Urban Cruiser Hyryder', 'Fortuner'],
  Kia: ['Seltos', 'Sonet', 'Carens'],
  Volkswagen: ['Virtus', 'Taigun', 'Polo'],
  Skoda: ['Slavia', 'Kushaq', 'Rapid'],
};

export const TIME_SLOTS = [
  '09:00 - 11:00',
  '11:00 - 13:00',
  '14:00 - 16:00',
  '16:00 - 18:00',
] as const;

export const DEFAULT_PLATFORM_SETTINGS = {
  defaultCommissionRate: 10,
  avgTransactionAssumption: 3000,
  expectedRevenuePerTx: 300,
  variableCostPerTx: 76,
  monthlyFixedCost: 30000,
  pilotCity: 'Sambalpur',
  cancellationWindowHours: 2,
};

export const WORKSHOP_IMAGES = {
  hero: '/src/assets/images/mechanic_inspection_team_1797080446077.jpg',
  bay: '/src/assets/images/garage_precision_bay_1797080443821.jpg',
  detailing: '/src/assets/images/garage_detailing_studio_1797080444028.jpg',
};

export const BOOKING_STATUS_ORDER = [
  'Pending',
  'Accepted',
  'Confirmed',
  'Vehicle Received',
  'Inspection',
  'Estimate Awaiting Approval',
  'Service In Progress',
  'Ready for Collection',
  'Completed',
] as const;

export const SUPER_ADMIN_BOOTSTRAP_EMAIL = 'aman9pc@gmail.com';
