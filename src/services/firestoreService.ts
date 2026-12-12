import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AuditLog,
  Booking,
  BookingStatus,
  BookingStatusHistory,
  CustomerProfile,
  Estimate,
  Garage,
  GaragePrivateCompliance,
  GarageStaff,
  GarageStaffInvite,
  Invoice,
  NotificationItem,
  PlatformSettings,
  Review,
  ServiceItem,
  ServicePrice,
  Settlement,
  SupportMessage,
  SupportTicket,
  UserAccount,
  UserRole,
  Vehicle,
  VehicleServiceHistoryRecord,
  VerificationStatus,
} from '../lib/types';
import {
  DEFAULT_PLATFORM_SETTINGS,
  SERVICE_CATEGORIES,
  SUPER_ADMIN_BOOTSTRAP_EMAIL,
  WORKSHOP_IMAGES,
} from '../lib/constants';
import { clampString, makeSafeId } from '../lib/validation';
import { validateInvoiceWithServer } from './apiService';

function makeBookingLockId(vehicleId: string, garageId: string, date: string, slot: string): string {
  const raw = `${vehicleId}_${garageId}_${date}_${slot}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const cleanDate = date.replace(/[^0-9]/g, '').slice(0, 10);
  return `lock_${cleanDate}_${hash.toString(36)}_${vehicleId.slice(0, 12)}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

// --- Public Discovery Reads ---

export async function fetchApprovedGarages(): Promise<Garage[]> {
  const path = 'garages';
  try {
    const q = query(
      collection(db, path),
      where('verificationStatus', '==', 'Approved'),
      where('isDeleted', '==', false),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Garage);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchActiveServices(): Promise<ServiceItem[]> {
  const path = 'services';
  try {
    const q = query(collection(db, path), where('isActive', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ServiceItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchActiveServicePrices(): Promise<ServicePrice[]> {
  const path = 'service_prices';
  try {
    const q = query(collection(db, path), where('isActive', '==', true), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ServicePrice);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPublishedReviews(garageId?: string): Promise<Review[]> {
  const path = 'reviews';
  try {
    const q = garageId
      ? query(
          collection(db, path),
          where('moderationStatus', '==', 'Published'),
          where('garageId', '==', garageId),
          orderBy('createdAt', 'desc'),
          limit(50)
        )
      : query(
          collection(db, path),
          where('moderationStatus', '==', 'Published'),
          limit(60)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Review);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const path = 'platform_settings/default';
  try {
    const snap = await getDoc(doc(db, 'platform_settings', 'default'));
    if (snap.exists()) {
      return snap.data() as PlatformSettings;
    }
    return { ...DEFAULT_PLATFORM_SETTINGS, updatedBy: 'system' };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

// --- User & Auth Account Operations ---

export async function ensureUserDocument(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}): Promise<UserAccount> {
  const path = `users/${firebaseUser.uid}`;
  try {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const snap = await getDoc(userRef);
    const email = (firebaseUser.email || '').toLowerCase();
    const isBootstrappedAdmin = firebaseUser.emailVerified && email === SUPER_ADMIN_BOOTSTRAP_EMAIL;

    if (!snap.exists()) {
      const initialRole: UserRole = isBootstrappedAdmin ? 'super_admin' : 'customer';
      const newAccount: UserAccount = {
        uid: firebaseUser.uid,
        role: initialRole,
        displayName: clampString(firebaseUser.displayName || email.split('@')[0] || 'AutoCare User', 100),
        email: clampString(email, 160),
        emailVerified: firebaseUser.emailVerified,
        garageId: '',
        status: 'active',
      };
      await setDoc(userRef, {
        ...newAccount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (isBootstrappedAdmin) {
        const adminRef = doc(db, 'admins', firebaseUser.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: firebaseUser.uid,
            email,
            grantedBy: 'bootstrap',
            createdAt: serverTimestamp(),
          });
        }
      }
      return newAccount;
    }

    const existing = snap.data() as UserAccount;
    if (existing.emailVerified !== firebaseUser.emailVerified) {
      await updateDoc(userRef, {
        emailVerified: firebaseUser.emailVerified,
        updatedAt: serverTimestamp(),
      });
      return { ...existing, emailVerified: firebaseUser.emailVerified };
    }
    return existing;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCustomerProfile(uid: string): Promise<CustomerProfile | null> {
  const path = `customer_profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'customer_profiles', uid));
    return snap.exists() ? (snap.data() as CustomerProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCustomerProfile(profile: Omit<CustomerProfile, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `customer_profiles/${profile.userId}`;
  try {
    const ref = doc(db, 'customer_profiles', profile.userId);
    const snap = await getDoc(ref);
    const sanitized = {
      userId: profile.userId,
      fullName: clampString(profile.fullName, 100),
      phone: clampString(profile.phone, 20),
      city: clampString(profile.city, 60),
      locality: clampString(profile.locality, 80),
      address: clampString(profile.address, 240),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        fullName: sanitized.fullName,
        phone: sanitized.phone,
        city: sanitized.city,
        locality: sanitized.locality,
        address: sanitized.address,
        updatedAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'users', profile.userId), {
      displayName: sanitized.fullName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function checkStaffInviteForEmail(email: string): Promise<GarageStaffInvite | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const path = `garage_staff_invites/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'garage_staff_invites', normalized));
    return snap.exists() ? (snap.data() as GarageStaffInvite) : null;
  } catch {
    return null;
  }
}

export async function claimStaffInvite(uid: string, email: string, invite: GarageStaffInvite): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      role: 'mechanic_staff',
      garageId: invite.garageId,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'garage_staff', invite.staffId), {
      staffUid: uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    void email;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Customer Vehicles & Service History ---

export async function fetchCustomerVehicles(uid: string): Promise<Vehicle[]> {
  const path = 'vehicles';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Vehicle).filter((v) => !v.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCustomerVehicle(
  uid: string,
  input: {
    registrationNumber: string;
    make: string;
    model: string;
    fuelType: Vehicle['fuelType'];
    year: number;
    odometerKm: number;
  }
): Promise<Vehicle> {
  const vehicleId = makeSafeId('veh');
  const path = `vehicles/${vehicleId}`;
  try {
    const record: Vehicle = {
      vehicleId,
      userId: uid,
      registrationNumber: clampString(input.registrationNumber.toUpperCase(), 20),
      make: clampString(input.make, 50),
      model: clampString(input.model, 60),
      fuelType: input.fuelType,
      year: Math.min(2030, Math.max(1985, Math.round(input.year))),
      odometerKm: Math.max(0, Math.round(input.odometerKm)),
      lastServiceDate: '',
      nextRecommendedServiceDate: '',
      isDeleted: false,
    };
    await setDoc(doc(db, 'vehicles', vehicleId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function softDeleteVehicle(vehicleId: string): Promise<void> {
  const path = `vehicles/${vehicleId}`;
  try {
    await updateDoc(doc(db, 'vehicles', vehicleId), {
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchVehicleServiceHistoryForCustomer(uid: string): Promise<VehicleServiceHistoryRecord[]> {
  const path = 'vehicle_service_history';
  try {
    const q = query(
      collection(db, path),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VehicleServiceHistoryRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchInvoicesForCustomer(uid: string): Promise<Invoice[]> {
  const path = 'invoices';
  try {
    const q = query(collection(db, path), where('customerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Invoice);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Bookings & End-to-End Lifecycle ---

export async function fetchBookingsForCustomer(uid: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Booking);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchBookingsForGarageOwner(ownerUid: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('garageOwnerId', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Booking);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchBookingsForStaff(staffUid: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('assignedStaffUid', '==', staffUid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Booking);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBookingWithLock(params: {
  customer: UserAccount;
  vehicle: Vehicle;
  garage: Garage;
  servicePrice: ServicePrice;
  appointmentDate: string;
  timeSlot: string;
  customerNotes: string;
  commissionRate: number;
}): Promise<Booking> {
  const bookingId = makeSafeId('bk');
  const lockId = makeBookingLockId(params.vehicle.vehicleId, params.garage.garageId, params.appointmentDate, params.timeSlot);
  const historyId = makeSafeId('hist');
  const estimateId = makeSafeId('est');
  const notifId = makeSafeId('ntf');
  const path = `bookings/${bookingId}`;

  const subtotal = Math.round((params.servicePrice.labourCharge + params.servicePrice.partsEstimate + params.servicePrice.additionalCharges) * 100) / 100;
  const taxAmount = Math.round(subtotal * (params.servicePrice.taxPercent / 100) * 100) / 100;
  const originalEstimateTotal = params.servicePrice.totalEstimate;

  const newBooking: Booking = {
    bookingId,
    customerId: params.customer.uid,
    customerName: clampString(params.customer.displayName || 'Customer', 100),
    garageId: params.garage.garageId,
    garageOwnerId: params.garage.ownerId,
    garageName: clampString(params.garage.name, 120),
    vehicleId: params.vehicle.vehicleId,
    vehicleLabel: clampString(`${params.vehicle.make} ${params.vehicle.model} (${params.vehicle.year} · ${params.vehicle.fuelType})`, 140),
    vehicleReg: clampString(params.vehicle.registrationNumber, 24),
    serviceId: params.servicePrice.serviceId,
    serviceName: clampString(params.servicePrice.serviceName, 100),
    serviceCategory: clampString(params.servicePrice.category, 60),
    appointmentDate: clampString(params.appointmentDate, 20),
    timeSlot: clampString(params.timeSlot, 40),
    status: 'Pending',
    originalEstimateTotal,
    revisedEstimateTotal: 0,
    finalBillAmount: 0,
    commissionRate: params.commissionRate,
    commissionAmount: 0,
    garagePayable: 0,
    assignedStaffId: '',
    assignedStaffName: '',
    assignedStaffUid: '',
    customerNotes: clampString(params.customerNotes, 500),
    cancellationReason: '',
    paymentMethod: 'Pay at Garage',
    paymentStatus: 'Unpaid',
    reviewSubmitted: false,
  };

  try {
    await runTransaction(db, async (tx) => {
      const lockRef = doc(db, 'booking_locks', lockId);
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists()) {
        throw new Error('A booking already exists for this vehicle, workshop, date, and time slot.');
      }

      tx.set(doc(db, 'bookings', bookingId), {
        ...newBooking,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(lockRef, {
        lockId,
        bookingId,
        customerId: params.customer.uid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'booking_status_history', historyId), {
        historyId,
        bookingId,
        customerId: params.customer.uid,
        garageId: params.garage.garageId,
        garageOwnerId: params.garage.ownerId,
        fromStatus: 'New',
        toStatus: 'Pending',
        changedByUid: params.customer.uid,
        changedByRole: params.customer.role,
        note: `Booking requested for ${params.appointmentDate} (${params.timeSlot})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'estimates', estimateId), {
        estimateId,
        bookingId,
        customerId: params.customer.uid,
        garageId: params.garage.garageId,
        garageOwnerId: params.garage.ownerId,
        version: 'original',
        labourCharge: params.servicePrice.labourCharge,
        partsCost: params.servicePrice.partsEstimate,
        additionalCharges: params.servicePrice.additionalCharges,
        taxAmount,
        totalAmount: originalEstimateTotal,
        inspectionNotes: 'Initial catalog estimate at booking time.',
        status: 'Approved',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        userId: params.garage.ownerId,
        bookingId,
        title: 'New Booking Request',
        message: `${newBooking.customerName} requested ${newBooking.serviceName} for ${newBooking.vehicleReg} on ${newBooking.appointmentDate} (${newBooking.timeSlot}).`,
        type: 'booking',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return newBooking;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function advanceBookingStatus(params: {
  booking: Booking;
  nextStatus: BookingStatus;
  actorUid: string;
  actorRole: string;
  note: string;
  assignedStaff?: GarageStaff | null;
  cancellationReason?: string;
  notifyUserId?: string;
  notifyTitle?: string;
  notifyMessage?: string;
  notifyType?: NotificationItem['type'];
}): Promise<void> {
  const path = `bookings/${params.booking.bookingId}`;
  const historyId = makeSafeId('hist');
  const notifId = makeSafeId('ntf');
  try {
    const batch = writeBatch(db);
    const bookingUpdate: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (params.assignedStaff) {
      bookingUpdate.assignedStaffId = params.assignedStaff.staffId;
      bookingUpdate.assignedStaffName = params.assignedStaff.name;
      bookingUpdate.assignedStaffUid = params.assignedStaff.staffUid || '';
    }
    if (params.cancellationReason !== undefined) {
      bookingUpdate.cancellationReason = clampString(params.cancellationReason, 300);
    }

    batch.update(doc(db, 'bookings', params.booking.bookingId), bookingUpdate);
    batch.set(doc(db, 'booking_status_history', historyId), {
      historyId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      garageId: params.booking.garageId,
      garageOwnerId: params.booking.garageOwnerId,
      fromStatus: params.booking.status,
      toStatus: params.nextStatus,
      changedByUid: params.actorUid,
      changedByRole: params.actorRole,
      note: clampString(params.note, 300),
      createdAt: serverTimestamp(),
    });

    if (params.notifyUserId && params.notifyTitle && params.notifyMessage) {
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        userId: params.notifyUserId,
        bookingId: params.booking.bookingId,
        title: clampString(params.notifyTitle, 120),
        message: clampString(params.notifyMessage, 400),
        type: params.notifyType || 'booking',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitRevisedEstimate(params: {
  booking: Booking;
  actorUid: string;
  actorRole: string;
  labourCharge: number;
  partsCost: number;
  additionalCharges: number;
  taxPercent: number;
  inspectionNotes: string;
}): Promise<void> {
  const estimateId = makeSafeId('est');
  const historyId = makeSafeId('hist');
  const notifId = makeSafeId('ntf');
  const path = `estimates/${estimateId}`;

  const subtotal = Math.round((params.labourCharge + params.partsCost + params.additionalCharges) * 100) / 100;
  const taxAmount = Math.round(subtotal * (params.taxPercent / 100) * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'estimates', estimateId), {
      estimateId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      garageId: params.booking.garageId,
      garageOwnerId: params.booking.garageOwnerId,
      version: 'revised',
      labourCharge: params.labourCharge,
      partsCost: params.partsCost,
      additionalCharges: params.additionalCharges,
      taxAmount,
      totalAmount,
      inspectionNotes: clampString(params.inspectionNotes, 500),
      status: 'Submitted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'bookings', params.booking.bookingId), {
      status: 'Estimate Awaiting Approval',
      revisedEstimateTotal: totalAmount,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'booking_status_history', historyId), {
      historyId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      garageId: params.booking.garageId,
      garageOwnerId: params.booking.garageOwnerId,
      fromStatus: params.booking.status,
      toStatus: 'Estimate Awaiting Approval',
      changedByUid: params.actorUid,
      changedByRole: params.actorRole,
      note: clampString(`Revised inspection estimate submitted: INR ${totalAmount}. ${params.inspectionNotes}`, 300),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      userId: params.booking.customerId,
      bookingId: params.booking.bookingId,
      title: 'Revised Estimate Requires Approval',
      message: `${params.booking.garageName} submitted a revised estimate of INR ${totalAmount} after inspection for ${params.booking.vehicleReg}.`,
      type: 'estimate',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function respondToRevisedEstimate(params: {
  booking: Booking;
  estimate: Estimate;
  decision: 'Approved' | 'Declined';
  customerRemark: string;
}): Promise<void> {
  const approvalId = makeSafeId('appr');
  const historyId = makeSafeId('hist');
  const notifId = makeSafeId('ntf');
  const path = `estimate_approvals/${approvalId}`;
  const nextStatus: BookingStatus = params.decision === 'Approved' ? 'Service In Progress' : 'Cancelled';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'estimate_approvals', approvalId), {
      approvalId,
      estimateId: params.estimate.estimateId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      garageId: params.booking.garageId,
      decision: params.decision,
      approvedAmount: params.estimate.totalAmount,
      customerRemark: clampString(params.customerRemark, 300),
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'estimates', params.estimate.estimateId), {
      status: params.decision,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'bookings', params.booking.bookingId), {
      status: nextStatus,
      cancellationReason: params.decision === 'Declined' ? clampString(params.customerRemark || 'Customer declined revised estimate.', 300) : '',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'booking_status_history', historyId), {
      historyId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      garageId: params.booking.garageId,
      garageOwnerId: params.booking.garageOwnerId,
      fromStatus: params.booking.status,
      toStatus: nextStatus,
      changedByUid: params.booking.customerId,
      changedByRole: 'customer',
      note: clampString(`Customer ${params.decision.toLowerCase()} revised estimate (INR ${params.estimate.totalAmount}).`, 300),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      userId: params.booking.garageOwnerId,
      bookingId: params.booking.bookingId,
      title: `Estimate ${params.decision}`,
      message: `${params.booking.customerName} ${params.decision.toLowerCase()} the revised estimate for ${params.booking.vehicleReg}.`,
      type: 'estimate',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function completeServiceAndGenerateInvoice(params: {
  booking: Booking;
  actorUid: string;
  actorRole: string;
  labourCharge: number;
  partsCost: number;
  additionalCharges: number;
  taxPercent: number;
  servicesPerformed: string;
  partsReplaced: string;
  mechanicNotes: string;
  nextRecommendedServiceDate: string;
  paymentMethod: Booking['paymentMethod'];
  variableCostPerTx: number;
}): Promise<Invoice> {
  const verified = await validateInvoiceWithServer({
    labourCharge: params.labourCharge,
    partsCost: params.partsCost,
    additionalCharges: params.additionalCharges,
    taxPercent: params.taxPercent,
    commissionRate: params.booking.commissionRate,
  });

  const invoiceId = `inv_${params.booking.bookingId}`;
  const settlementId = `stl_${params.booking.bookingId}`;
  const recordId = `vsh_${params.booking.bookingId}`;
  const historyId = makeSafeId('hist');
  const notifId = makeSafeId('ntf');
  const invoiceNumber = `AC-${params.booking.bookingId.slice(-6).toUpperCase()}`;
  const path = `invoices/${invoiceId}`;

  const invoiceObj: Invoice = {
    invoiceId,
    invoiceNumber,
    bookingId: params.booking.bookingId,
    customerId: params.booking.customerId,
    customerName: params.booking.customerName,
    garageId: params.booking.garageId,
    garageOwnerId: params.booking.garageOwnerId,
    garageName: params.booking.garageName,
    vehicleLabel: `${params.booking.vehicleLabel} · ${params.booking.vehicleReg}`,
    servicesSummary: clampString(params.servicesPerformed, 300),
    labourCharge: params.labourCharge,
    partsCost: params.partsCost,
    additionalCharges: params.additionalCharges,
    taxAmount: verified.taxAmount,
    finalTotal: verified.finalTotal,
    commissionRate: verified.commissionRate,
    commissionAmount: verified.commissionAmount,
    garagePayable: verified.garagePayable,
    paymentStatus: params.paymentMethod === 'Pay at Garage' ? 'Pending' : 'Recorded',
  };

  try {
    await runTransaction(db, async (tx) => {
      const invRef = doc(db, 'invoices', invoiceId);
      const invSnap = await tx.get(invRef);
      if (invSnap.exists()) {
        throw new Error('An invoice has already been generated for this booking.');
      }

      tx.set(invRef, {
        ...invoiceObj,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'settlements', settlementId), {
        settlementId,
        garageId: params.booking.garageId,
        garageOwnerId: params.booking.garageOwnerId,
        garageName: params.booking.garageName,
        bookingId: params.booking.bookingId,
        grossAmount: verified.finalTotal,
        commissionRate: verified.commissionRate,
        commissionAmount: verified.commissionAmount,
        garagePayable: verified.garagePayable,
        variableCostEstimate: params.variableCostPerTx,
        settlementStatus: 'Pending',
        referenceNote: `Invoice ${invoiceNumber} generated`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'vehicle_service_history', recordId), {
        recordId,
        vehicleId: params.booking.vehicleId,
        customerId: params.booking.customerId,
        bookingId: params.booking.bookingId,
        garageId: params.booking.garageId,
        garageOwnerId: params.booking.garageOwnerId,
        garageName: params.booking.garageName,
        serviceDate: new Date().toISOString().slice(0, 10),
        servicesPerformed: clampString(params.servicesPerformed, 300),
        partsReplaced: clampString(params.partsReplaced || 'None', 300),
        labourCharges: params.labourCharge,
        finalBill: verified.finalTotal,
        mechanicNotes: clampString(params.mechanicNotes, 500),
        invoiceId,
        nextRecommendedServiceDate: clampString(params.nextRecommendedServiceDate, 24),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(doc(db, 'bookings', params.booking.bookingId), {
        status: 'Ready for Collection',
        finalBillAmount: verified.finalTotal,
        commissionAmount: verified.commissionAmount,
        garagePayable: verified.garagePayable,
        paymentMethod: params.paymentMethod,
        paymentStatus: params.paymentMethod === 'Pay at Garage' ? 'Unpaid' : 'Recorded',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'booking_status_history', historyId), {
        historyId,
        bookingId: params.booking.bookingId,
        customerId: params.booking.customerId,
        garageId: params.booking.garageId,
        garageOwnerId: params.booking.garageOwnerId,
        fromStatus: params.booking.status,
        toStatus: 'Ready for Collection',
        changedByUid: params.actorUid,
        changedByRole: params.actorRole,
        note: clampString(`Service finished. Invoice ${invoiceNumber} issued for INR ${verified.finalTotal}.`, 300),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        userId: params.booking.customerId,
        bookingId: params.booking.bookingId,
        title: 'Vehicle Ready for Collection',
        message: `${params.booking.vehicleReg} is ready at ${params.booking.garageName}. Final invoice ${invoiceNumber}: INR ${verified.finalTotal}.`,
        type: 'completion',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return invoiceObj;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been generated')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function confirmVehicleCollection(booking: Booking): Promise<void> {
  const path = `bookings/${booking.bookingId}`;
  const historyId = makeSafeId('hist');
  const notifId = makeSafeId('ntf');
  const today = new Date().toISOString().slice(0, 10);
  const nextDate = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.bookingId), {
      status: 'Completed',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'vehicles', booking.vehicleId), {
      lastServiceDate: today,
      nextRecommendedServiceDate: nextDate,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'booking_status_history', historyId), {
      historyId,
      bookingId: booking.bookingId,
      customerId: booking.customerId,
      garageId: booking.garageId,
      garageOwnerId: booking.garageOwnerId,
      fromStatus: booking.status,
      toStatus: 'Completed',
      changedByUid: booking.customerId,
      changedByRole: 'customer',
      note: 'Customer confirmed vehicle collection and service completion.',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      userId: booking.garageOwnerId,
      bookingId: booking.bookingId,
      title: 'Vehicle Collection Confirmed',
      message: `${booking.customerName} confirmed collection for ${booking.vehicleReg} (${booking.bookingId}).`,
      type: 'completion',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchBookingDetails(bookingId: string): Promise<{
  history: BookingStatusHistory[];
  estimates: Estimate[];
  invoice: Invoice | null;
}> {
  try {
    const [histSnap, estSnap, invSnap] = await Promise.all([
      getDocs(query(collection(db, 'booking_status_history'), where('bookingId', '==', bookingId), limit(50))),
      getDocs(query(collection(db, 'estimates'), where('bookingId', '==', bookingId), limit(20))),
      getDoc(doc(db, 'invoices', `inv_${bookingId}`)),
    ]);
    return {
      history: histSnap.docs.map((d) => d.data() as BookingStatusHistory),
      estimates: estSnap.docs.map((d) => d.data() as Estimate),
      invoice: invSnap.exists() ? (invSnap.data() as Invoice) : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `bookings/${bookingId}`);
  }
}

// --- Reviews ---

export async function submitVerifiedReview(params: {
  booking: Booking;
  rating: number;
  comment: string;
}): Promise<void> {
  const reviewId = `rev_${params.booking.bookingId}`;
  const path = `reviews/${reviewId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'reviews', reviewId), {
      reviewId,
      bookingId: params.booking.bookingId,
      customerId: params.booking.customerId,
      customerName: params.booking.customerName,
      garageId: params.booking.garageId,
      garageOwnerId: params.booking.garageOwnerId,
      garageName: params.booking.garageName,
      rating: Math.min(5, Math.max(1, Math.round(params.rating))),
      comment: clampString(params.comment, 600),
      isVerifiedBooking: true,
      garageResponse: '',
      moderationStatus: 'Published',
      reportReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'bookings', params.booking.bookingId), {
      reviewSubmitted: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function respondToReviewAsPartner(reviewId: string, responseText: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      garageResponse: clampString(responseText, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reportReview(reviewId: string, reason: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      moderationStatus: 'Flagged',
      reportReason: clampString(reason, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Partner Registration & Workshop Management ---

export async function registerGaragePartner(params: {
  user: UserAccount;
  name: string;
  city: string;
  locality: string;
  address: string;
  operatingHours: string;
  dailyCapacity: number;
  serviceCategories: string[];
  supportedBrands: string[];
  availableSlots: string[];
  ownerName: string;
  contactPhone: string;
  contactEmail: string;
  businessRegNumber: string;
  gstNumber: string;
  payoutUpi: string;
}): Promise<Garage> {
  const garageId = makeSafeId('gar');
  const logId = makeSafeId('log');
  const path = `garages/${garageId}`;

  const garageObj: Garage = {
    garageId,
    ownerId: params.user.uid,
    name: clampString(params.name, 120),
    city: clampString(params.city, 60),
    locality: clampString(params.locality, 80),
    address: clampString(params.address, 240),
    operatingHours: clampString(params.operatingHours, 80),
    dailyCapacity: Math.min(100, Math.max(1, Math.round(params.dailyCapacity))),
    serviceCategories: params.serviceCategories.slice(0, 15),
    supportedBrands: params.supportedBrands.slice(0, 25),
    availableSlots: params.availableSlots.slice(0, 12),
    verificationStatus: 'Pending',
    ratingAvg: 0,
    reviewCount: 0,
    coverImage: WORKSHOP_IMAGES.bay,
    isDeleted: false,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'garages', garageId), {
      ...garageObj,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'garages', garageId, 'private', 'compliance'), {
      garageId,
      ownerId: params.user.uid,
      ownerName: clampString(params.ownerName, 100),
      contactPhone: clampString(params.contactPhone, 20),
      contactEmail: clampString(params.contactEmail, 160),
      businessRegNumber: clampString(params.businessRegNumber, 60),
      gstNumber: clampString(params.gstNumber, 30),
      payoutUpi: clampString(params.payoutUpi, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.user.role === 'customer') {
      batch.update(doc(db, 'users', params.user.uid), {
        role: 'garage_partner',
        garageId,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.user.uid,
      actorRole: params.user.role,
      action: 'PARTNER_REGISTERED',
      targetCollection: 'garages',
      targetId: garageId,
      summary: `Workshop ${garageObj.name} in ${garageObj.locality}, ${garageObj.city} submitted for verification.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return garageObj;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchMyGarageData(ownerUid: string): Promise<{
  garage: Garage | null;
  compliance: GaragePrivateCompliance | null;
  prices: ServicePrice[];
  staff: GarageStaff[];
  settlements: Settlement[];
  reviews: Review[];
}> {
  try {
    const garSnap = await getDocs(query(collection(db, 'garages'), where('ownerId', '==', ownerUid), limit(5)));
    if (garSnap.empty) {
      return { garage: null, compliance: null, prices: [], staff: [], settlements: [], reviews: [] };
    }
    const garage = garSnap.docs[0].data() as Garage;
    const [compSnap, priceSnap, staffSnap, stlSnap, revSnap] = await Promise.all([
      getDoc(doc(db, 'garages', garage.garageId, 'private', 'compliance')),
      getDocs(query(collection(db, 'service_prices'), where('ownerId', '==', ownerUid), limit(100))),
      getDocs(query(collection(db, 'garage_staff'), where('ownerId', '==', ownerUid), limit(50))),
      getDocs(query(collection(db, 'settlements'), where('garageOwnerId', '==', ownerUid), limit(100))),
      getDocs(query(collection(db, 'reviews'), where('garageOwnerId', '==', ownerUid), limit(100))),
    ]);

    return {
      garage,
      compliance: compSnap.exists() ? (compSnap.data() as GaragePrivateCompliance) : null,
      prices: priceSnap.docs.map((d) => d.data() as ServicePrice),
      staff: staffSnap.docs.map((d) => d.data() as GarageStaff),
      settlements: stlSnap.docs.map((d) => d.data() as Settlement),
      reviews: revSnap.docs.map((d) => d.data() as Review),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'garages');
  }
}

export async function saveServicePrice(params: {
  garage: Garage;
  service: ServiceItem;
  vehicleSegment: ServicePrice['vehicleSegment'];
  labourCharge: number;
  partsEstimate: number;
  additionalCharges: number;
  taxPercent: number;
  durationMinutes: number;
  warrantyText: string;
}): Promise<ServicePrice> {
  const priceId = makeSafeId('prc');
  const path = `service_prices/${priceId}`;
  const subtotal = Math.round((params.labourCharge + params.partsEstimate + params.additionalCharges) * 100) / 100;
  const totalEstimate = Math.round((subtotal + subtotal * (params.taxPercent / 100)) * 100) / 100;

  const item: ServicePrice = {
    priceId,
    garageId: params.garage.garageId,
    ownerId: params.garage.ownerId,
    garageName: params.garage.name,
    serviceId: params.service.serviceId,
    serviceName: params.service.name,
    category: params.service.category,
    vehicleSegment: params.vehicleSegment,
    labourCharge: params.labourCharge,
    partsEstimate: params.partsEstimate,
    additionalCharges: params.additionalCharges,
    taxPercent: params.taxPercent,
    totalEstimate,
    durationMinutes: Math.max(15, Math.round(params.durationMinutes)),
    warrantyText: clampString(params.warrantyText, 120),
    isActive: true,
  };

  try {
    await setDoc(doc(db, 'service_prices', priceId), {
      ...item,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function addGarageStaffMember(params: {
  garage: Garage;
  name: string;
  role: GarageStaff['role'];
  specialization: string;
  phone: string;
  staffEmail: string;
}): Promise<GarageStaff> {
  const staffId = makeSafeId('stf');
  const normalizedEmail = clampString(params.staffEmail.toLowerCase(), 160);
  const path = `garage_staff/${staffId}`;
  const staffObj: GarageStaff = {
    staffId,
    garageId: params.garage.garageId,
    ownerId: params.garage.ownerId,
    staffUid: '',
    staffEmail: normalizedEmail,
    name: clampString(params.name, 100),
    role: params.role,
    specialization: clampString(params.specialization, 120),
    phone: clampString(params.phone, 20),
    isActive: true,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'garage_staff', staffId), {
      ...staffObj,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (normalizedEmail) {
      batch.set(doc(db, 'garage_staff_invites', normalizedEmail), {
        inviteEmail: normalizedEmail,
        staffId,
        garageId: params.garage.garageId,
        garageName: params.garage.name,
        ownerId: params.garage.ownerId,
        role: params.role,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return staffObj;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Notifications ---

export async function fetchUserNotifications(uid: string): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Customer Support ---

export async function fetchCustomerTickets(uid: string): Promise<SupportTicket[]> {
  const path = 'support_tickets';
  try {
    const q = query(
      collection(db, path),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportTicket);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSupportTicket(params: {
  user: UserAccount;
  bookingId: string;
  category: SupportTicket['category'];
  priority: SupportTicket['priority'];
  subject: string;
  description: string;
  refundRequested: boolean;
}): Promise<SupportTicket> {
  const ticketId = makeSafeId('tkt');
  const msgId = makeSafeId('msg');
  const path = `support_tickets/${ticketId}`;
  const ticket: SupportTicket = {
    ticketId,
    customerId: params.user.uid,
    customerName: params.user.displayName,
    bookingId: clampString(params.bookingId, 128),
    category: params.category,
    priority: params.priority,
    status: 'Open',
    subject: clampString(params.subject, 140),
    description: clampString(params.description, 1000),
    refundRequested: params.refundRequested,
    refundStatus: params.refundRequested ? 'Requested' : 'None',
    satisfactionRating: 0,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'support_tickets', ticketId), {
      ...ticket,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'support_messages', msgId), {
      messageId: msgId,
      ticketId,
      customerId: params.user.uid,
      senderUid: params.user.uid,
      senderRole: 'customer',
      senderName: params.user.displayName,
      body: clampString(params.description, 1000),
      isInternalNote: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return ticket;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchTicketMessages(ticketId: string, isAdminUser: boolean): Promise<SupportMessage[]> {
  const path = 'support_messages';
  try {
    const q = isAdminUser
      ? query(collection(db, path), where('ticketId', '==', ticketId), orderBy('createdAt', 'asc'), limit(100))
      : query(
          collection(db, path),
          where('ticketId', '==', ticketId),
          where('isInternalNote', '==', false),
          orderBy('createdAt', 'asc'),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportMessage);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function postSupportMessage(params: {
  ticket: SupportTicket;
  senderUid: string;
  senderRole: 'customer' | 'super_admin';
  senderName: string;
  body: string;
  isInternalNote: boolean;
}): Promise<void> {
  const messageId = makeSafeId('msg');
  const path = `support_messages/${messageId}`;
  try {
    await setDoc(doc(db, 'support_messages', messageId), {
      messageId,
      ticketId: params.ticket.ticketId,
      customerId: params.ticket.customerId,
      senderUid: params.senderUid,
      senderRole: params.senderRole,
      senderName: clampString(params.senderName, 100),
      body: clampString(params.body, 1000),
      isInternalNote: params.senderRole === 'super_admin' ? params.isInternalNote : false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function rateSupportTicket(ticketId: string, rating: number): Promise<void> {
  const path = `support_tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      satisfactionRating: Math.min(5, Math.max(1, Math.round(rating))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Super Admin Operations ---

export async function fetchAdminDashboardSnapshot(): Promise<{
  users: UserAccount[];
  vehicles: Vehicle[];
  garages: Garage[];
  services: ServiceItem[];
  bookings: Booking[];
  settlements: Settlement[];
  reviews: Review[];
  tickets: SupportTicket[];
  auditLogs: AuditLog[];
  settings: PlatformSettings;
}> {
  try {
    const [
      usersSnap,
      vehSnap,
      garSnap,
      svcSnap,
      bkSnap,
      stlSnap,
      revSnap,
      tktSnap,
      logSnap,
      settings,
    ] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'vehicles'), limit(200))),
      getDocs(query(collection(db, 'garages'), limit(100))),
      getDocs(query(collection(db, 'services'), limit(100))),
      getDocs(query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(250))),
      getDocs(query(collection(db, 'settlements'), limit(250))),
      getDocs(query(collection(db, 'reviews'), limit(150))),
      getDocs(query(collection(db, 'support_tickets'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(150))),
      fetchPlatformSettings(),
    ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserAccount),
      vehicles: vehSnap.docs.map((d) => d.data() as Vehicle).filter((v) => !v.isDeleted),
      garages: garSnap.docs.map((d) => d.data() as Garage),
      services: svcSnap.docs.map((d) => d.data() as ServiceItem),
      bookings: bkSnap.docs.map((d) => d.data() as Booking),
      settlements: stlSnap.docs.map((d) => d.data() as Settlement),
      reviews: revSnap.docs.map((d) => d.data() as Review),
      tickets: tktSnap.docs.map((d) => d.data() as SupportTicket),
      auditLogs: logSnap.docs.map((d) => d.data() as AuditLog),
      settings,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_snapshot');
  }
}

export async function adminUpdateGarageStatus(params: {
  garage: Garage;
  status: VerificationStatus;
  adminUid: string;
}): Promise<void> {
  const path = `garages/${params.garage.garageId}`;
  const logId = makeSafeId('log');
  const notifId = makeSafeId('ntf');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'garages', params.garage.garageId), {
      verificationStatus: params.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.adminUid,
      actorRole: 'super_admin',
      action: `GARAGE_${params.status.toUpperCase().replace(/\s+/g, '_')}`,
      targetCollection: 'garages',
      targetId: params.garage.garageId,
      summary: `Workshop ${params.garage.name} status updated to ${params.status}.`,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      userId: params.garage.ownerId,
      bookingId: '',
      title: `Workshop Verification: ${params.status}`,
      message: `Your workshop ${params.garage.name} is now marked as ${params.status}.`,
      type: 'booking',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateUserRole(params: {
  targetUser: UserAccount;
  newRole: UserRole;
  garageId: string;
  status: UserAccount['status'];
  adminUid: string;
}): Promise<void> {
  const path = `users/${params.targetUser.uid}`;
  const logId = makeSafeId('log');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.targetUser.uid), {
      role: params.newRole,
      garageId: clampString(params.garageId, 128),
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    if (params.newRole === 'super_admin') {
      batch.set(doc(db, 'admins', params.targetUser.uid), {
        uid: params.targetUser.uid,
        email: params.targetUser.email,
        grantedBy: params.adminUid,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.adminUid,
      actorRole: 'super_admin',
      action: 'USER_ROLE_UPDATED',
      targetCollection: 'users',
      targetId: params.targetUser.uid,
      summary: `Updated ${params.targetUser.email} to role=${params.newRole}, status=${params.status}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateSettlementStatus(params: {
  settlement: Settlement;
  status: Settlement['settlementStatus'];
  referenceNote: string;
  adminUid: string;
}): Promise<void> {
  const path = `settlements/${params.settlement.settlementId}`;
  const logId = makeSafeId('log');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'settlements', params.settlement.settlementId), {
      settlementStatus: params.status,
      referenceNote: clampString(params.referenceNote, 240),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.adminUid,
      actorRole: 'super_admin',
      action: `SETTLEMENT_${params.status.toUpperCase()}`,
      targetCollection: 'settlements',
      targetId: params.settlement.settlementId,
      summary: `Settlement ${params.settlement.settlementId} (${params.settlement.garageName}) marked ${params.status}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminSavePlatformSettings(
  settings: Omit<PlatformSettings, 'updatedAt'>,
  adminUid: string
): Promise<void> {
  const path = 'platform_settings/default';
  const logId = makeSafeId('log');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'platform_settings', 'default'), {
      ...settings,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: adminUid,
      actorRole: 'super_admin',
      action: 'PLATFORM_SETTINGS_UPDATED',
      targetCollection: 'platform_settings',
      targetId: 'default',
      summary: `Commission=${settings.defaultCommissionRate}%, Fixed=INR ${settings.monthlyFixedCost}, Var=INR ${settings.variableCostPerTx}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminCreateOrUpdateServiceItem(
  item: Omit<ServiceItem, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  adminUid: string
): Promise<void> {
  const path = `services/${item.serviceId}`;
  const logId = makeSafeId('log');
  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(doc(db, 'services', item.serviceId), {
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'services', item.serviceId), {
        name: clampString(item.name, 100),
        category: clampString(item.category, 60),
        description: clampString(item.description, 300),
        baseBenchmarkPrice: item.baseBenchmarkPrice,
        estimatedDurationMinutes: item.estimatedDurationMinutes,
        isActive: item.isActive,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: adminUid,
      actorRole: 'super_admin',
      action: isNew ? 'SERVICE_CREATED' : 'SERVICE_UPDATED',
      targetCollection: 'services',
      targetId: item.serviceId,
      summary: `${item.name} (INR ${item.baseBenchmarkPrice})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminModerateReview(
  reviewId: string,
  moderationStatus: Review['moderationStatus'],
  adminUid: string
): Promise<void> {
  const path = `reviews/${reviewId}`;
  const logId = makeSafeId('log');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reviews', reviewId), {
      moderationStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: adminUid,
      actorRole: 'super_admin',
      action: `REVIEW_${moderationStatus.toUpperCase()}`,
      targetCollection: 'reviews',
      targetId: reviewId,
      summary: `Review ${reviewId} set to ${moderationStatus}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateSupportTicket(params: {
  ticket: SupportTicket;
  status: SupportTicket['status'];
  refundStatus: SupportTicket['refundStatus'];
  adminUid: string;
}): Promise<void> {
  const path = `support_tickets/${params.ticket.ticketId}`;
  const logId = makeSafeId('log');
  const notifId = makeSafeId('ntf');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'support_tickets', params.ticket.ticketId), {
      status: params.status,
      refundStatus: params.refundStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.adminUid,
      actorRole: 'super_admin',
      action: 'SUPPORT_TICKET_UPDATED',
      targetCollection: 'support_tickets',
      targetId: params.ticket.ticketId,
      summary: `Ticket ${params.ticket.ticketId} status=${params.status}, refund=${params.refundStatus}`,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      userId: params.ticket.customerId,
      bookingId: params.ticket.bookingId,
      title: `Support Ticket Updated: ${params.status}`,
      message: `Your support ticket "${params.ticket.subject}" is now ${params.status}${params.refundStatus !== 'None' ? ` (Refund: ${params.refundStatus})` : ''}.`,
      type: 'support',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminBootstrapPlatformCatalogue(adminUid: string): Promise<void> {
  const path = 'services';
  try {
    const batch = writeBatch(db);
    const benchmarks: Record<string, { price: number; mins: number; desc: string }> = {
      'General Car Service': { price: 2999, mins: 180, desc: 'Engine oil & filter change, 40-point inspection, coolant & brake fluid top-up, wash.' },
      'Engine Repair': { price: 6500, mins: 360, desc: 'OBD diagnostic scan, compression check, timing & gasket repairs.' },
      'Brake Service': { price: 1850, mins: 120, desc: 'Front/rear brake pad replacement, rotor skimming check, brake bleeding.' },
      'AC Repair': { price: 2400, mins: 150, desc: 'AC gas recharge, compressor & condenser leak test, cabin filter cleaning.' },
      'Battery Replacement': { price: 4200, mins: 45, desc: 'Alternator charging test and OEM-spec battery fitment with warranty.' },
      'Tyre Replacement': { price: 4800, mins: 60, desc: 'Tubeless tyre mounting, valve replacement, and wheel balancing.' },
      'Wheel Alignment': { price: 950, mins: 60, desc: '3D computerized 4-wheel alignment and steering geometry calibration.' },
      'Denting and Painting': { price: 3800, mins: 480, desc: 'Panel dent removal, primer, OEM-matched paint booth finish.' },
      'Washing and Detailing': { price: 1200, mins: 90, desc: 'Foam wash, interior vacuum & sanitization, exterior wax polish.' },
      'Oil Change': { price: 1650, mins: 60, desc: 'Synthetic or semi-synthetic oil flush and OEM oil filter replacement.' },
      'Electrical Repairs': { price: 1450, mins: 120, desc: 'Wiring harness diagnostics, starter motor, lighting, and sensor repair.' },
      'Emergency Repairs': { price: 1100, mins: 90, desc: 'On-spot breakdown diagnostics, jump-start, and flat tyre assistance in Sambalpur.' },
    };

    for (const cat of SERVICE_CATEGORIES) {
      const serviceId = `svc_${cat.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      const info = benchmarks[cat];
      batch.set(doc(db, 'services', serviceId), {
        serviceId,
        name: cat,
        category: cat,
        description: info.desc,
        baseBenchmarkPrice: info.price,
        estimatedDurationMinutes: info.mins,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'platform_settings', 'default'), {
      ...DEFAULT_PLATFORM_SETTINGS,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });

    const logId = makeSafeId('log');
    batch.set(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: adminUid,
      actorRole: 'super_admin',
      action: 'CATALOGUE_INITIALIZED',
      targetCollection: 'services',
      targetId: 'all_12_categories',
      summary: 'Initialized 12 master service categories and default financial parameters.',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function getCurrentUserUid(): string | null {
  return auth.currentUser?.uid || null;
}
