import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, FlaskConical, ShoppingBag, ArrowRight, ShieldCheck,
  CheckCircle2, Lock, Calendar, Clock, MapPin, User
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLocation, DEFAULT_LOCATIONS } from '../context/LocationContext';
import { bookLabTest } from '../services/databaseService';
import { recordAndPlayNotification } from '../utils/notificationSound';
import { calculateDiagnosticBookPricing } from '../utils/cartPricing';
import RazorpayCheckoutModal from './RazorpayCheckoutModal';

const COLLECTION_SLOTS = [
  '06:00 AM - 07:00 AM (Early Fasting)',
  '07:00 AM - 08:00 AM (Fasting)',
  '08:00 AM - 09:00 AM (Fasting)',
  '09:00 AM - 10:30 AM (Regular)',
  '04:00 PM - 06:00 PM (Evening Non-Fasting)',
];

export default function PopularTestBookModal({ test, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();
  const { currentLocation } = useLocation();

  const [patientName, setPatientName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [district, setDistrict] = useState(currentLocation?.city || DEFAULT_LOCATIONS[0].city);
  const [pincode, setPincode] = useState(currentLocation?.pincode || DEFAULT_LOCATIONS[0].pincode);
  const [address, setAddress] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [selectedSlot, setSelectedSlot] = useState(COLLECTION_SLOTS[1]);

  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isBookingConfirmed, setIsBookingConfirmed] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState('');
  const bookingRef = useRef('');
  const paymentHandledRef = useRef(false);

  useEffect(() => {
    if (!test) return;
    const rawName = (user?.full_name || user?.name || '').trim();
    setPatientName(rawName && rawName !== 'Patient' && rawName !== 'Rahul Verma' ? rawName : '');
    const cleanPhone = String(user?.contact || user?.phone || '').replace(/\D/g, '').slice(-10);
    setContactNumber(cleanPhone);
    setDistrict(currentLocation?.city || DEFAULT_LOCATIONS[0].city);
    setPincode(currentLocation?.pincode || DEFAULT_LOCATIONS[0].pincode);
    setAddress(user?.address || '');
    setIsCheckoutOpen(false);
    setIsBookingConfirmed(false);
    setConfirmedBookingId('');
    bookingRef.current = '';
    paymentHandledRef.current = false;
  }, [test?.id, user]);

  if (!test) return null;

  const pricing = calculateDiagnosticBookPricing(test);
  const cleanPhoneInput = String(contactNumber || '').replace(/\D/g, '');
  const formattedAddress = `${address.trim()}, ${district}, Assam - ${pincode}`;

  const handleProceedToCheckout = (e) => {
    e.preventDefault();
    if (isCheckoutOpen) return;
    if (!patientName.trim()) {
      addToast('Please enter patient full name', 'error');
      return;
    }
    if (cleanPhoneInput.length < 10) {
      addToast('Please enter a valid 10-digit mobile number', 'error');
      return;
    }
    if (!/^\d{6}$/.test(String(pincode || '').trim())) {
      addToast('Please enter a valid 6-digit Assam PIN code', 'error');
      return;
    }
    if (!address.trim()) {
      addToast('Please enter your sample collection address', 'error');
      return;
    }
    if (!selectedDate) {
      addToast('Please select a sample collection date', 'error');
      return;
    }

    paymentHandledRef.current = false;
    bookingRef.current = `ASM-DX-${pincode}-${Math.floor(1000 + Math.random() * 9000)}`;
    setIsCheckoutOpen(true);
  };

  const buildBookingPayload = (refId, paymentDetails = null) => {
    const pid = paymentDetails?.paymentId || paymentDetails?.razorpay_payment_id || '';
    const isOnlinePaid = Boolean(pid && pid !== 'PAY_ON_DELIVERY');
    return {
      id: refId,
      bookingId: refId,
      booking_number: refId,
      type: 'Diagnostic Lab Test',
      itemType: 'lab',
      serviceType: 'Diagnostic Lab Test',
      displayType: 'Diagnostic Lab Test',
      category: test.category || 'Diagnostic Test',
      testName: test.name,
      testCode: test.testCode || `DX-${Math.floor(100 + Math.random() * 900)}`,
      bookedDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      collectionDate: selectedDate,
      date: selectedDate,
      time: selectedSlot,
      patientName: patientName.trim(),
      phone: cleanPhoneInput,
      patientPhone: cleanPhoneInput,
      userId: user?.id || null,
      userEmail: user?.email || '',
      status: 'Pending Approval',
      paymentStatus: isOnlinePaid ? 'Paid (UPI / Razorpay Verified)' : 'Pay on Collection',
      paymentMethod: isOnlinePaid ? (paymentDetails?.method || 'Razorpay') : 'Pay on Sample Collection',
      paymentId: isOnlinePaid ? pid : '',
      orderId: paymentDetails?.orderId || '',
      specimen: test.specimen || test.sampleType || 'Blood / Serum Sample (NABL Barcoded)',
      collectionAddress: formattedAddress,
      phlebotomist: {
        name: 'Bikash Das',
        id: 'ZM-PHL-AS-14',
        phone: '+91 92791 25091',
        vaccinated: true,
      },
      reportingDoctor: 'Dr. Pranabesh Sarma, MD Pathology (Reg No. AMC-29182-AS)',
      mrp: pricing.mrp,
      discount_percentage: pricing.discountPercent,
      price: pricing.finalSellingPrice,
      totalAmount: pricing.payableTotal,
      parametersSummary: `${test.name} - Home Sample Collection Booked`,
      createdAt: new Date().toISOString(),
    };
  };

  const handlePaymentSuccess = async (paymentData) => {
    if (paymentHandledRef.current) {
      return { success: false, message: 'This payment has already been processed.' };
    }
    paymentHandledRef.current = true;

    const refId = bookingRef.current || `ASM-DX-${pincode}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newBooking = buildBookingPayload(refId, paymentData);

    try {
      await bookLabTest(newBooking);
      try {
        recordAndPlayNotification({
          type: 'book',
          title: 'Diagnostic Test Awaiting Approval',
          actionText: `Booking #${refId} Pending Approval`,
          desc: `Your booking for ${test.name} on ${selectedDate} (${selectedSlot}) was received.`,
          sender: 'Dispur Central Pathology Lab',
          category: 'Diagnostic Lab Test',
          status: 'Pending Approval',
          statusBadge: 'bg-amber-50 text-amber-700 border border-amber-200',
          refId,
          linkType: 'lab',
          phone: cleanPhoneInput,
          patientPhone: cleanPhoneInput,
          patientName: patientName.trim(),
        });
      } catch (_) {}

      setConfirmedBookingId(refId);
      setIsCheckoutOpen(false);
      setIsBookingConfirmed(true);
      window.dispatchEvent(new CustomEvent('zestmed_booking_updated'));
      return { success: true };
    } catch (err) {
      paymentHandledRef.current = false;
      const message = err?.message || 'Diagnostic booking could not be saved. Please retry.';
      addToast(message, 'error');
      return { success: false, message };
    }
  };

  return (
    <>
      {!isCheckoutOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
          onClick={onClose}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header matching Instant Buy Now popup */}
            <div className="px-6 py-4 border-b border-slate-100 bg-[#F8FAFC] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#007A64] flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#0B1E3F]">Instant Book Now</h3>
                  <p className="text-[11px] text-slate-500 font-medium">Direct checkout without adding to cart</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
                aria-label="Close Book Now popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isBookingConfirmed ? (
              <div className="p-6 text-center space-y-4 overflow-y-auto">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <h4 className="text-lg font-extrabold text-[#0B1E3F]">Booking Received!</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    Booking <span className="font-mono font-bold text-slate-700">{confirmedBookingId}</span> for{' '}
                    {test.name} is saved and awaiting Lab Executive approval.
                  </p>
                </div>
                <div className="flex flex-col gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/patient-dashboard');
                    }}
                    className="w-full py-2.5 bg-[#007A64] hover:bg-[#006852] text-white font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                  >
                    View in Patient Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                  >
                    Continue Browsing
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleProceedToCheckout} className="p-6 space-y-4 overflow-y-auto flex-1">
                {/* Selected Lab Test Card matching Instant Buy Now popup */}
                <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
                  <div className="w-16 h-16 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center overflow-hidden shrink-0">
                    {test.image ? (
                      <img
                        src={test.image}
                        alt={test.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <FlaskConical className="w-7 h-7 text-[#007A64]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-[#0B1E3F] leading-snug line-clamp-2">
                      {test.name}
                    </h4>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5 truncate">
                      {test.sampleType || 'Blood Sample'} • {test.reportTime || '6–12 Hours'}
                    </p>
                  </div>
                </div>

                {/* Price Breakdown matching Instant Buy Now popup */}
                <div className="rounded-2xl border border-slate-200/90 p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>MRP (1 test)</span>
                    <span className="font-semibold text-slate-800">₹{pricing.mrp.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Discount ({pricing.discountPercent}% OFF)</span>
                    <span>-₹{pricing.discountAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700 font-semibold">
                    <span>Selling Price</span>
                    <span>₹{pricing.finalSellingPrice.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Sample Collection Charges</span>
                    <span className="font-semibold text-emerald-700">FREE</span>
                  </div>
                  <div className="border-t border-slate-200 pt-2.5 flex justify-between items-baseline">
                    <span className="text-sm font-extrabold text-[#0B1E3F]">Final Payable Amount</span>
                    <span className="text-lg font-black text-[#007A64]">₹{pricing.payableTotal.toFixed(2)}</span>
                  </div>
                </div>

                {/* Patient & Sample Collection Details */}
                <div className="rounded-2xl border border-slate-200/90 p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Patient Name</label>
                      <div className="relative">
                        <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={patientName}
                          onChange={(e) => setPatientName(e.target.value)}
                          placeholder="Full name"
                          className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Mobile Number</label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        value={contactNumber}
                        onChange={(e) => setContactNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="10-digit mobile"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="font-semibold text-slate-700 block mb-1">Assam Hub / District</label>
                      <select
                        value={district}
                        onChange={(e) => {
                          setDistrict(e.target.value);
                          const match = DEFAULT_LOCATIONS.find((l) => l.city === e.target.value);
                          if (match) setPincode(match.pincode);
                        }}
                        className="w-full pl-2.5 pr-7 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none bg-white truncate"
                      >
                        {DEFAULT_LOCATIONS.map((loc) => (
                          <option key={`${loc.city}-${loc.pincode}`} value={loc.city}>
                            {loc.city}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">PIN Code</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Collection Address</label>
                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="House / Flat No., Road / Lane, Landmark"
                        className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Collection Date</label>
                      <div className="relative">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="date"
                          required
                          value={selectedDate}
                          min={new Date().toISOString().split('T')[0]}
                          onChange={(e) => setSelectedDate(e.target.value)}
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Time Slot</label>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <select
                          value={selectedSlot}
                          onChange={(e) => setSelectedSlot(e.target.value)}
                          className="w-full pl-8 pr-8 py-2 rounded-xl border border-slate-200 focus:border-[#007A64] outline-none bg-white"
                        >
                          {COLLECTION_SLOTS.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Proceed to Checkout CTA matching Instant Buy Now popup */}
                <button
                  type="submit"
                  className="w-full py-3 px-5 bg-[#007A64] hover:bg-[#006852] text-white font-extrabold text-sm rounded-xl transition flex items-center justify-center gap-2 shadow-sm cursor-pointer active:scale-95"
                >
                  <Lock className="w-4 h-4" />
                  <span>Proceed to Checkout • ₹{pricing.payableTotal.toFixed(2)}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>NABL Certified Lab Protocol • Direct Instant Checkout</span>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <RazorpayCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        amount={pricing.payableTotal}
        bookingId={bookingRef.current}
        bookingType="lab"
        serviceTitle={test.name}
        bookingData={buildBookingPayload(bookingRef.current)}
        orderDetails={{
          title: test.name,
          patientName: patientName.trim(),
          phone: cleanPhoneInput,
          totalAmount: pricing.payableTotal,
        }}
        onPaymentSuccess={handlePaymentSuccess}
      />
    </>
  );
}
