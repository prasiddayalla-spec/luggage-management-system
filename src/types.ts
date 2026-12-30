export type PageId =
  | 'landing'
  | 'login'
  | 'admin-dashboard'
  | 'staff-dashboard'
  | 'visitors'
  | 'deposit'
  | 'lockers'
  | 'verify-face'
  | 'verify-mobile'
  | 'retrieval'
  | 'history'
  | 'reports'
  | 'users'
  | 'settings';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: 'admin' | 'staff';
  locationId: number | null;
}

export interface AuthStatus {
  needsAdminSetup: boolean;
  hasEnvAdmin: boolean;
  geminiConfigured: boolean;
  smsConfigured: boolean;
  whatsappConfigured: boolean;
}

export interface LocationItem {
  id: number;
  name: string;
  code: string;
  venue_type: string;
  peak_mode: number;
  overdue_hours: number;
  locker_count?: number;
  available_count?: number;
  occupied_count?: number;
}

export interface LockerItem {
  id: number;
  location_id: number;
  locker_number: string;
  size: 'Small' | 'Medium' | 'Large';
  status: 'available' | 'occupied' | 'maintenance';
  updated_at: string;
  location_name: string;
  location_code: string;
  booking_code: string | null;
  booking_status: string | null;
  deposit_at: string | null;
  retrieval_at: string | null;
  luggage_category: string | null;
  luggage_description: string | null;
  visitor_name: string | null;
  mobile_masked: string | null;
}

export interface BookingRecord {
  id: number;
  booking_code: string;
  visitor_name: string;
  mobile_masked: string;
  locker_number: string;
  locker_size: 'Small' | 'Medium' | 'Large';
  location_name: string;
  location_code?: string;
  luggage_category: string;
  luggage_description: string;
  size_requested: 'Small' | 'Medium' | 'Large';
  status: 'active' | 'overdue' | 'retrieved';
  deposit_at: string;
  retrieval_at: string | null;
  face_verified: number;
  face_confidence: number | null;
  face_liveness_passed: number;
  face_verified_at?: string | null;
  otp_verified: number;
  otp_verified_type: string | null;
  otp_verified_at?: string | null;
  failed_attempts: number;
  locked_until: string | null;
  is_valuable: number;
  is_sample: number;
  face_image_url: string | null;
  luggage_image_url: string | null;
  has_enrolled_face?: boolean;
  retrieval_receipt_code?: string | null;
  release_mode?: string | null;
  manual_face_check?: number | null;
  rush_mode_active?: boolean;
}

export interface ReceiptData {
  type: 'deposit' | 'retrieval';
  bookingCode: string;
  receiptCode?: string;
  visitorName: string;
  mobileMasked: string;
  lockerNumber: string;
  lockerSize: string;
  locationName: string;
  luggageCategory: string;
  luggageDescription: string;
  depositAt: string;
  retrievedAt?: string;
  faceConfidence?: number | null;
  verificationMethod?: string;
  releasedBy?: string;
  luggageImageUrl?: string | null;
  eReceiptStatus?: 'sent' | 'queued_unconfigured' | 'failed';
  eReceiptChannel?: 'sms' | 'whatsapp';
  eReceiptNote?: string;
}

export interface DashboardSummary {
  kpis: {
    totalLockers: number;
    availableLockers: number;
    occupiedLockers: number;
    maintenanceLockers: number;
    activeBookings: number;
    overdueBookings: number;
    todayDeposits: number;
    todayRetrievals: number;
    failedVerifications: number;
  };
  peakMode: boolean;
  rushMode: boolean;
  sizeBreakdown: Array<{
    size: string;
    total: number;
    available: number;
    occupied: number;
    maintenance: number;
  }>;
  locationBreakdown: Array<{
    id: number;
    name: string;
    code: string;
    venue_type: string;
    peak_mode: number;
    total: number;
    available: number;
    occupied: number;
  }>;
  overdueList: Array<{
    booking_code: string;
    luggage_category: string;
    deposit_at: string;
    failed_attempts: number;
    visitor_name: string;
    mobile_masked: string;
    locker_number: string;
    size: string;
    location_name: string;
  }>;
  recentBookings: Array<{
    booking_code: string;
    luggage_category: string;
    status: string;
    deposit_at: string;
    retrieval_at: string | null;
    face_verified: number;
    otp_verified: number;
    is_valuable: number;
    is_sample: number;
    visitor_name: string;
    mobile_masked: string;
    locker_number: string;
    size: string;
    location_name: string;
  }>;
  failedEvents: Array<{
    id: number;
    action: string;
    entity_id: string;
    details: string;
    severity: string;
    actor_name: string;
    created_at: string;
  }>;
  services: {
    geminiConfigured: boolean;
    smsConfigured: boolean;
    whatsappConfigured: boolean;
  };
}
