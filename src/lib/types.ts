export type UserRole = 'customer' | 'garage_partner' | 'mechanic_staff' | 'super_admin';

export type VerificationStatus = 'Pending' | 'Under Review' | 'Approved' | 'Rejected' | 'Suspended';

export type BookingStatus =
  | 'Pending'
  | 'Accepted'
  | 'Rejected'
  | 'Confirmed'
  | 'Vehicle Received'
  | 'Inspection'
  | 'Estimate Awaiting Approval'
  | 'Service In Progress'
  | 'Ready for Collection'
  | 'Completed'
  | 'Cancelled';

export type FuelType = 'Petrol' | 'Diesel' | 'CNG' | 'Electric' | 'Hybrid';

export interface UserAccount {
  uid: string;
  role: UserRole;
  displayName: string;
  email: string;
  emailVerified: boolean;
  garageId: string;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerProfile {
  userId: string;
  fullName: string;
  phone: string;
  city: string;
  locality: string;
  address: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Vehicle {
  vehicleId: string;
  userId: string;
  registrationNumber: string;
  make: string;
  model: string;
  fuelType: FuelType;
  year: number;
  odometerKm: number;
  lastServiceDate: string;
  nextRecommendedServiceDate: string;
  isDeleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Garage {
  garageId: string;
  ownerId: string;
  name: string;
  city: string;
  locality: string;
  address: string;
  operatingHours: string;
  dailyCapacity: number;
  serviceCategories: string[];
  supportedBrands: string[];
  availableSlots: string[];
  verificationStatus: VerificationStatus;
  ratingAvg: number;
  reviewCount: number;
  coverImage: string;
  isDeleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GaragePrivateCompliance {
  garageId: string;
  ownerId: string;
  ownerName: string;
  contactPhone: string;
  contactEmail: string;
  businessRegNumber: string;
  gstNumber: string;
  payoutUpi: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GarageStaff {
  staffId: string;
  garageId: string;
  ownerId: string;
  staffUid: string;
  staffEmail: string;
  name: string;
  role: 'Senior Mechanic' | 'Service Advisor' | 'Technician' | 'Detailing Specialist';
  specialization: string;
  phone: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GarageStaffInvite {
  inviteEmail: string;
  staffId: string;
  garageId: string;
  garageName: string;
  ownerId: string;
  role: 'Senior Mechanic' | 'Service Advisor' | 'Technician' | 'Detailing Specialist';
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceItem {
  serviceId: string;
  name: string;
  category: string;
  description: string;
  baseBenchmarkPrice: number;
  estimatedDurationMinutes: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServicePrice {
  priceId: string;
  garageId: string;
  ownerId: string;
  garageName: string;
  serviceId: string;
  serviceName: string;
  category: string;
  vehicleSegment: 'All' | 'Hatchback' | 'Sedan' | 'SUV';
  labourCharge: number;
  partsEstimate: number;
  additionalCharges: number;
  taxPercent: number;
  totalEstimate: number;
  durationMinutes: number;
  warrantyText: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Booking {
  bookingId: string;
  customerId: string;
  customerName: string;
  garageId: string;
  garageOwnerId: string;
  garageName: string;
  vehicleId: string;
  vehicleLabel: string;
  vehicleReg: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: string;
  appointmentDate: string;
  timeSlot: string;
  status: BookingStatus;
  originalEstimateTotal: number;
  revisedEstimateTotal: number;
  finalBillAmount: number;
  commissionRate: number;
  commissionAmount: number;
  garagePayable: number;
  assignedStaffId: string;
  assignedStaffName: string;
  assignedStaffUid: string;
  customerNotes: string;
  cancellationReason: string;
  paymentMethod: 'Pay at Garage' | 'Cash' | 'UPI Recorded';
  paymentStatus: 'Unpaid' | 'Recorded';
  reviewSubmitted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookingStatusHistory {
  historyId: string;
  bookingId: string;
  customerId: string;
  garageId: string;
  garageOwnerId: string;
  fromStatus: string;
  toStatus: string;
  changedByUid: string;
  changedByRole: string;
  note: string;
  createdAt?: unknown;
}

export interface Estimate {
  estimateId: string;
  bookingId: string;
  customerId: string;
  garageId: string;
  garageOwnerId: string;
  version: 'original' | 'revised';
  labourCharge: number;
  partsCost: number;
  additionalCharges: number;
  taxAmount: number;
  totalAmount: number;
  inspectionNotes: string;
  status: 'Submitted' | 'Approved' | 'Declined';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Invoice {
  invoiceId: string;
  invoiceNumber: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  garageId: string;
  garageOwnerId: string;
  garageName: string;
  vehicleLabel: string;
  servicesSummary: string;
  labourCharge: number;
  partsCost: number;
  additionalCharges: number;
  taxAmount: number;
  finalTotal: number;
  commissionRate: number;
  commissionAmount: number;
  garagePayable: number;
  paymentStatus: 'Pending' | 'Recorded';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VehicleServiceHistoryRecord {
  recordId: string;
  vehicleId: string;
  customerId: string;
  bookingId: string;
  garageId: string;
  garageOwnerId: string;
  garageName: string;
  serviceDate: string;
  servicesPerformed: string;
  partsReplaced: string;
  labourCharges: number;
  finalBill: number;
  mechanicNotes: string;
  invoiceId: string;
  nextRecommendedServiceDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  reviewId: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  garageId: string;
  garageOwnerId: string;
  garageName: string;
  rating: number;
  comment: string;
  isVerifiedBooking: boolean;
  garageResponse: string;
  moderationStatus: 'Published' | 'Flagged' | 'Hidden';
  reportReason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  notificationId: string;
  userId: string;
  bookingId: string;
  title: string;
  message: string;
  type: 'booking' | 'inspection' | 'estimate' | 'completion' | 'reminder' | 'support';
  isRead: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportTicket {
  ticketId: string;
  customerId: string;
  customerName: string;
  bookingId: string;
  category: 'Booking Issue' | 'Billing & Estimate' | 'Service Quality' | 'Refund Request' | 'General Enquiry';
  priority: 'Low' | 'Medium' | 'High';
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  subject: string;
  description: string;
  refundRequested: boolean;
  refundStatus: 'None' | 'Requested' | 'Approved' | 'Settled';
  satisfactionRating: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportMessage {
  messageId: string;
  ticketId: string;
  customerId: string;
  senderUid: string;
  senderRole: 'customer' | 'super_admin';
  senderName: string;
  body: string;
  isInternalNote: boolean;
  createdAt?: unknown;
}

export interface Settlement {
  settlementId: string;
  garageId: string;
  garageOwnerId: string;
  garageName: string;
  bookingId: string;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  garagePayable: number;
  variableCostEstimate: number;
  settlementStatus: 'Pending' | 'Settled' | 'Refunded';
  referenceNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformSettings {
  defaultCommissionRate: number;
  avgTransactionAssumption: number;
  expectedRevenuePerTx: number;
  variableCostPerTx: number;
  monthlyFixedCost: number;
  pilotCity: string;
  cancellationWindowHours: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}
