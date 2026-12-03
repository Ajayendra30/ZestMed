import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, Stethoscope, Star, Calendar, Clock, MapPin,
  Video, CheckCircle2, ShieldCheck, User, Phone,
  Search, ArrowRight, Heart, Filter, CreditCard, Banknote, Lock
} from 'lucide-react';
import { DOCTOR_SPECIALTIES, matchesSpecialty } from '../mock-data/doctorsData';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { bookDoctorAppointment, getDoctors } from '../services/databaseService';
import { enforceAuth } from '../utils/authGuard';
import { launchRazorpayCheckout } from '../services/razorpayClient';
import { recordAndPlayNotification } from '../utils/notificationSound';
import {
  clampConsultationDateIST,
  getDefaultConsultationDateIST,
  getDoctorAvailableDayLabels,
  getDoctorAvailableSlots,
  isDoctorAvailableOnDate,
} from '../utils/doctorCatalog';

export default function BookDoctorModal({ isOpen, onClose, onOpenSeniorPickup }) {
  const navigate = useNavigate();
  const { user, openAuth } = useAuth();
  const { addToast } = useToast();
  const [selectedSpecialty, setSelectedSpecialty] = useState('All Specialties');
  const [searchDoctor, setSearchDoctor] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [consultMode, setConsultMode] = useState('Clinic Visit');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [minConsultationDate, setMinConsultationDate] = useState(() => getDefaultConsultationDateIST());
  const [selectedDate, setSelectedDate] = useState(() => getDefaultConsultationDateIST());
  const [paymentMode, setPaymentMode] = useState('online'); // 'online' (Razorpay) or 'clinic'
  const [patientDetails, setPatientDetails] = useState({
    name: '',
    phone: user?.contact || user?.phone || '',
    age: user?.age || '',
    symptoms: ''
  });
  const [bookingConfirmed, setBookingConfirmed] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [doctorsList, setDoctorsList] = useState([]);
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true);
  const [doctorLoadError, setDoctorLoadError] = useState('');

  useEffect(() => {
    let isMounted = true;
    async function loadDocs() {
      try {
        if (isMounted) setIsLoadingDoctors(true);
        if (isMounted) setDoctorLoadError('');
        const docs = await getDoctors();
        if (isMounted) setDoctorsList(Array.isArray(docs) ? docs : []);
      } catch (err) {
        console.warn('Error fetching doctors in modal:', err);
        if (isMounted) {
          setDoctorsList([]);
          setDoctorLoadError(err?.message || 'Doctor profiles could not be loaded. Please retry.');
        }
      } finally {
        if (isMounted) setIsLoadingDoctors(false);
      }
    }
    loadDocs();
    const refreshDoctors = () => loadDocs();
    const handleStorage = (event) => {
      if (!event?.key || event.key === 'zestmed_catalog_sync') loadDocs();
    };
    window.addEventListener('zestmed:catalog-change', refreshDoctors);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', refreshDoctors);
    return () => {
      isMounted = false;
      window.removeEventListener('zestmed:catalog-change', refreshDoctors);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', refreshDoctors);
    };
  }, []);

  useEffect(() => {
    const syncIstDate = () => {
      const nextMin = getDefaultConsultationDateIST();
      setMinConsultationDate(nextMin);
      setSelectedDate((current) => (!current || current < nextMin ? nextMin : current));
    };
    syncIstDate();
    const timer = window.setInterval(syncIstDate, 30000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (user) {
      setPatientDetails((prev) => ({
        ...prev,
        name: prev.name || user.name || '',
        phone: prev.phone || user.contact || user.phone || '',
        age: prev.age || user.age || ''
      }));
    }
  }, [user]);

  if (!isOpen) return null;

  const filteredDoctors = doctorsList.filter((doc) => {
    const matchSpecialty = matchesSpecialty(doc, selectedSpecialty);
    const matchQuery = !searchDoctor.trim() ||
      (doc.name || '').toLowerCase().includes(searchDoctor.toLowerCase()) ||
      (doc.specialty || '').toLowerCase().includes(searchDoctor.toLowerCase()) ||
      (doc.specialization || '').toLowerCase().includes(searchDoctor.toLowerCase()) ||
      (doc.department || '').toLowerCase().includes(searchDoctor.toLowerCase()) ||
      (doc.hospital || '').toLowerCase().includes(searchDoctor.toLowerCase());
    return matchSpecialty && matchQuery;
  });

  const handleSelectDoctor = (doc) => {
    setSelectedDoctor(doc);
    setSelectedSlot('');
    setBookingConfirmed(null);
  };

  const availableDays = getDoctorAvailableDayLabels(selectedDoctor);
  const availableSlots = getDoctorAvailableSlots(selectedDoctor);
  const doctorAvailableOnDate = selectedDoctor ? isDoctorAvailableOnDate(selectedDoctor, selectedDate) : false;
  const consultationFee = Number(selectedDoctor?.fee);
  const hasConsultationFee = Number.isFinite(consultationFee) && consultationFee > 0;

  const saveDoctorAppointment = async (apptId, paymentDetails = null) => {
    const effectiveDate = clampConsultationDateIST(selectedDate);
    if (effectiveDate !== selectedDate) setSelectedDate(effectiveDate);
    const pid = paymentDetails?.paymentId || paymentDetails?.razorpay_payment_id || paymentDetails?.transaction_id || paymentDetails?.id;
    const isPaidOnline = Boolean(
      paymentDetails &&
      pid &&
      pid !== 'PAY_AT_CLINIC' &&
      pid !== 'clinic'
    );
    const newBooking = {
      id: apptId,
      bookingId: apptId,
      appointment_number: apptId,
      doctor_id: selectedDoctor.id,
      type: 'Doctor Appointment',
      category: 'doctor',
      title: selectedDoctor.name,
      doctor: selectedDoctor.name,
      doctorName: selectedDoctor.name,
      doctorSpecialty: selectedDoctor.specialty,
      specialty: selectedDoctor.specialty,
      doctorDegree: selectedDoctor.qualification || selectedDoctor.degree || '',
      doctorHospital: selectedDoctor.hospital,
      hospital: selectedDoctor.hospital,
      date: effectiveDate,
      time: selectedSlot,
      slot: selectedSlot,
      mode: consultMode,
      fee: selectedDoctor.fee,
      price: selectedDoctor.fee,
      patientName: patientDetails.name,
      patientPhone: patientDetails.phone,
      phone: patientDetails.phone,
      userId: user?.id || null,
      userEmail: user?.email || '',
      patientAge: patientDetails.age,
      symptoms: patientDetails.symptoms || '',
      status: 'Confirmed',
      paymentStatus: isPaidOnline ? 'Paid (UPI / Razorpay Verified)' : 'Pay at Clinic',
      paymentMethod: isPaidOnline ? (paymentDetails?.paymentMethod || 'Razorpay (UPI - Verified)') : 'Pay at Clinic Desk',
      paymentId: pid && pid !== 'PAY_AT_CLINIC' ? pid : '',
      orderId: paymentDetails?.orderId || paymentDetails?.razorpay_order_id || '',
      createdAt: new Date().toISOString()
    };

    let confirmedDate = effectiveDate;
    try {
      const savedBooking = await bookDoctorAppointment(newBooking);
      confirmedDate = savedBooking?.date || savedBooking?.appointment_date || effectiveDate;

      // Play audible notification chime & record Book notification
      try {
        recordAndPlayNotification({
          type: 'book',
          title: 'Doctor Appointment Confirmed',
          actionText: `Booking #${apptId} Confirmed`,
          desc: `Your Doctor Appointment scheduled for ${confirmedDate} (${selectedSlot}) is confirmed.`,
          sender: selectedDoctor.name,
          category: 'doctor',
          refId: apptId,
          linkType: 'doctor',
          phone: patientDetails.phone,
          patientPhone: patientDetails.phone,
          patientName: patientDetails.name
        });
      } catch (notifyErr) {
        console.warn('Audio/Notification record ignored:', notifyErr);
      }
    } catch (err) {
      console.error('Failed to save doctor appointment:', err);
      setIsSubmitting(false);
      addToast(err?.message || 'Appointment could not be saved. Please retry.', 'error');
      return;
    }

    setBookingConfirmed({
      apptId,
      doctor: selectedDoctor,
      mode: consultMode,
      date: confirmedDate,
      slot: selectedSlot,
      patient: patientDetails,
      fee: selectedDoctor.fee,
      paymentDetails
    });
    setIsSubmitting(false);
    addToast(`Appointment scheduled with ${selectedDoctor.name}!`, 'success');
  };

  const handleConfirmBooking = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!user) {
      if (onClose) onClose();
      enforceAuth({
        user,
        navigate,
        openAuth,
        toastMessage: 'Please login to book a doctor appointment',
        addToast
      });
      return;
    }

    if (!patientDetails.name.trim()) {
      addToast('Please enter the patient name', 'error');
      return;
    }
    if (!patientDetails.phone.trim() || patientDetails.phone.length < 10) {
      addToast('Please enter a valid 10-digit mobile number', 'error');
      return;
    }

    if (!selectedDoctor?.id) {
      addToast('Choose a doctor from the active catalog.', 'error');
      return;
    }
    if (!hasConsultationFee) {
      addToast('This doctor does not have a valid consultation fee configured.', 'error');
      return;
    }
    const effectiveDate = clampConsultationDateIST(selectedDate);
    if (effectiveDate !== selectedDate) setSelectedDate(effectiveDate);
    if (!isDoctorAvailableOnDate(selectedDoctor, effectiveDate)) {
      addToast(`This doctor is not available on the selected date${availableDays.length ? `. Available days: ${availableDays.join(', ')}` : '.'}`, 'warning');
      return;
    }
    if (!selectedSlot || !availableSlots.includes(selectedSlot)) {
      addToast('Choose an available appointment time slot.', 'warning');
      return;
    }

    const apptId = `ZM-DOC-${Math.floor(10000 + Math.random() * 90000)}`;

    if (paymentMode === 'online') {
      setIsSubmitting(true);
      launchRazorpayCheckout({
        amount: consultationFee,
        bookingId: apptId,
        bookingType: 'doctor',
        bookingData: {
          appointment_number: apptId,
          doctor_id: selectedDoctor.id,
          patientName: patientDetails.name,
          phone: patientDetails.phone,
          doctorName: selectedDoctor.name,
          specialty: selectedDoctor.specialty,
          date: effectiveDate,
          time: selectedSlot,
          mode: consultMode,
          fees: consultationFee,
          status: 'Confirmed',
          paymentStatus: 'Pending',
          symptoms: patientDetails.symptoms || '',
          userId: user?.id || null,
        },
        serviceTitle: `Doctor Consultation: ${selectedDoctor.name}`,
        customer: {
          name: patientDetails.name,
          phone: patientDetails.phone,
          email: user?.email || 'patient@zestmed.in'
        },
        onSuccess: (verifiedTxn) => {
          saveDoctorAppointment(apptId, verifiedTxn);
        },
        onFailure: (err) => {
          setIsSubmitting(false);
          addToast(err?.message || 'Payment was not completed.', 'error');
        },
        onDismiss: () => {
          setIsSubmitting(false);
          addToast('Payment cancelled. You can choose Pay at Clinic.', 'info');
        }
      });
    } else {
      setIsSubmitting(true);
      setTimeout(() => {
        saveDoctorAppointment(apptId, { paymentId: 'PAY_AT_CLINIC' });
      }, 400);
    }
  };

  const handleReset = () => {
    setSelectedDoctor(null);
    setBookingConfirmed(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity">
      <div
        className="bg-white rounded-3xl shadow-2xl border border-border w-full max-w-3xl max-h-[92vh] flex flex-col overflow-y-auto animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-gradient-to-r from-teal-50 to-white sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#008F83] text-white flex items-center justify-center shadow-sm shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Book Doctor Consultation
                </h3>
                <span className="text-[10px] font-bold bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">
                  Guwahati Top Specialists
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium">
                Verified physicians & specialists across Guwahati • Clinic Visit & Online Consult
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {bookingConfirmed ? (
            /* Confirmed Screen */
            <div className="space-y-5 text-center py-2">
              <div className="w-16 h-16 rounded-3xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h4 className="text-xl font-black text-slate-900">
                  Consultation Confirmed!
                </h4>
                <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
                  Your appointment with {bookingConfirmed.doctor.name} has been booked. A confirmation SMS & WhatsApp reminder have been sent.
                </p>
              </div>

              {/* Appointment Card */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 text-left text-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <span className="text-slate-500 font-medium">Appointment ID</span>
                  <span className="font-mono font-bold text-[#008F83] text-sm">{bookingConfirmed.apptId}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Doctor</span>
                    <strong className="text-slate-800">{bookingConfirmed.doctor.name}</strong>
                    <span className="text-slate-500 block text-[11px]">{bookingConfirmed.doctor.specialty}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Slot & Mode</span>
                    <strong className="text-slate-800">{bookingConfirmed.date ? `${bookingConfirmed.date} • ` : ''}{bookingConfirmed.slot}</strong>
                    <span className="text-[#008F83] block text-[11px] font-semibold">{bookingConfirmed.mode}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Patient</span>
                    <strong className="text-slate-800">{bookingConfirmed.patient.name} ({bookingConfirmed.patient.age || 'Adult'})</strong>
                    <span className="text-slate-500 block text-[11px]">{bookingConfirmed.patient.phone}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Clinic Location / Center</span>
                    <strong className="text-slate-800">{bookingConfirmed.doctor.hospital}</strong>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Consultation Fee</span>
                    <span className="text-base font-black text-slate-900">₹{bookingConfirmed.fee}</span>
                  </div>
                  {bookingConfirmed.paymentDetails?.paymentId && bookingConfirmed.paymentDetails.paymentId !== 'PAY_AT_CLINIC' ? (
                    <div className="text-right">
                      <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full font-bold text-[11px] inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Paid via Razorpay
                      </span>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                        Txn: {bookingConfirmed.paymentDetails.paymentId}
                      </p>
                    </div>
                  ) : (
                    <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full font-bold text-[11px]">
                      Pay at Clinic
                    </span>
                  )}
                </div>

                {/* Free Senior Citizen Cab CTA */}
                <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="text-[11px] text-teal-900">
                    <strong>Need transport for a Senior Citizen?</strong>
                    <p className="text-teal-700">Free round-trip pick-up & drop within 10km in Guwahati.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSeniorPickup && onOpenSeniorPickup();
                    }}
                    className="px-3 py-1.5 bg-[#008F83] text-white rounded-lg text-xs font-bold hover:bg-[#007a70] whitespace-nowrap shadow-xs"
                  >
                    Book Free Cab
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    handleReset();
                    navigate('/patient-dashboard');
                  }}
                  className="flex-1 bg-white hover:bg-slate-50 text-[#008F83] border border-[#008F83] font-bold py-3 text-xs sm:text-sm rounded-xl transition shadow-xs cursor-pointer"
                >
                  View in Dashboard
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex-1 bg-[#008F83] hover:bg-[#007a70] text-white font-bold py-3 text-xs sm:text-sm rounded-xl transition shadow-sm cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : selectedDoctor ? (
            /* Selected Doctor Detail & Booking Form */
            <form onSubmit={handleConfirmBooking} className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedDoctor(null)}
                className="text-xs text-[#008F83] font-bold hover:underline flex items-center gap-1 mb-2"
              >
                ← Back to All Doctors
              </button>

              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start gap-4">
                <img
                  src={selectedDoctor.avatar}
                  alt={selectedDoctor.name}
                  className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-slate-200 shadow-xs"
                  onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = '/contact-doctor.png'; }}
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-base font-bold text-slate-900">{selectedDoctor.name}</h4>
                    <span className="text-[10px] font-bold bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">
                      {selectedDoctor.specialty}
                    </span>
                  </div>
                <p className="text-xs text-slate-500 font-medium">{selectedDoctor.degree || 'Qualification not provided'}{selectedDoctor.experience ? ` • ${selectedDoctor.experience}` : ''}</p>
                  <p className="text-xs text-slate-700 mt-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#008F83]" />
                    <span>{selectedDoctor.hospital}</span>
                  </p>
                  <div className="flex items-center gap-3 mt-2 text-xs">
                    {selectedDoctor.rating != null && <><span className="font-bold text-amber-600">{selectedDoctor.rating}</span><span className="text-slate-400">•</span></>}
                    <span className="font-black text-slate-900">₹{Number(selectedDoctor.fee).toLocaleString('en-IN')} Consultation Fee</span>
                  </div>
                </div>
              </div>

              {/* Select Mode */}
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">Select Consultation Mode</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setConsultMode('Clinic Visit')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                      consultMode === 'Clinic Visit'
                        ? 'border-[#008F83] bg-teal-50 text-[#008F83]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                    <span>In-Person Clinic Visit (Guwahati)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsultMode('Video Consult')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                      consultMode === 'Video Consult'
                        ? 'border-[#008F83] bg-teal-50 text-[#008F83]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Video className="w-4 h-4" />
                    <span>Instant Video Consultation</span>
                  </button>
                </div>
              </div>

              {/* Slot Selection */}
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">Available Appointment Slot</label>
                <label className="mb-2 block text-xs text-slate-600">Appointment date
                  <input type="date" min={minConsultationDate} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#008F83]" />
                </label>
                <p className={`mb-2 text-[11px] font-semibold ${doctorAvailableOnDate ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {doctorAvailableOnDate ? `Available days: ${availableDays.join(', ')}` : `Not available on this day. ${availableDays.length ? `Available days: ${availableDays.join(', ')}.` : 'Schedule is not configured.'}`}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`py-2 px-3 rounded-xl border text-center transition font-semibold ${
                        selectedSlot === slot
                          ? 'border-[#008F83] bg-[#008F83] text-white'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                  {!availableSlots.length && <p className="col-span-full rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">No appointment times are configured for this doctor.</p>}
                </div>
              </div>

              {/* Patient Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 mb-1 block">Patient Full Name *</label>
                  <input
                    type="text"
                    required
                    value={patientDetails.name}
                    onChange={(e) => setPatientDetails({ ...patientDetails, name: e.target.value })}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:border-[#008F83] outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 block">Age (Yrs)</label>
                  <input
                    type="number"
                    value={patientDetails.age}
                    onChange={(e) => setPatientDetails({ ...patientDetails, age: e.target.value })}
                    placeholder="e.g. 45"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:border-[#008F83] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 block">Contact Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={patientDetails.phone}
                    onChange={(e) => setPatientDetails({ ...patientDetails, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:border-[#008F83] outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 block">Primary Health Concern / Symptoms</label>
                  <input
                    type="text"
                    value={patientDetails.symptoms}
                    onChange={(e) => setPatientDetails({ ...patientDetails, symptoms: e.target.value })}
                    placeholder="e.g. Fever, chest heaviness, joint pain"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:border-[#008F83] outline-none"
                  />
                </div>
              </div>

              {/* Payment Method Selector */}
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1.5 block">Payment Method</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('online')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer ${
                      paymentMode === 'online'
                        ? 'border-[#008F83] bg-teal-50/80 text-[#008F83] ring-1 ring-[#008F83]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-[#008F83]" />
                      <div className="text-left">
                        <span className="block font-bold">Pay Online (Razorpay)</span>
                        <span className="text-[10px] text-slate-500 font-normal">UPI, Cards, NetBanking</span>
                      </div>
                    </div>
                    {paymentMode === 'online' && <CheckCircle2 className="w-4 h-4 text-[#008F83]" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMode('clinic')}
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer ${
                      paymentMode === 'clinic'
                        ? 'border-[#008F83] bg-teal-50/80 text-[#008F83] ring-1 ring-[#008F83]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Banknote className="w-4 h-4 text-emerald-600" />
                      <div className="text-left">
                        <span className="block font-bold">Pay at Clinic</span>
                        <span className="text-[10px] text-slate-500 font-normal">Cash / UPI during visit</span>
                      </div>
                    </div>
                    {paymentMode === 'clinic' && <CheckCircle2 className="w-4 h-4 text-[#008F83]" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedDoctor?.id || !selectedSlot || !doctorAvailableOnDate || !availableSlots.includes(selectedSlot) || !hasConsultationFee}
                  className="w-full bg-[#008F83] hover:bg-[#007a70] text-white font-bold py-3 text-sm rounded-xl transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'Processing Appointment...'
                      : paymentMode === 'online'
                      ? `Pay ₹${consultationFee.toLocaleString('en-IN')} via Razorpay & Confirm`
                      : `Confirm Booking • Pay ₹${consultationFee.toLocaleString('en-IN')} at Clinic`}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            /* Doctors Directory List */
            <div className="space-y-4">
              {/* Search & Specialties Filters */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchDoctor}
                    onChange={(e) => setSearchDoctor(e.target.value)}
                    placeholder="Search doctor by name, specialty, or hospital in Guwahati..."
                    className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:border-[#008F83] outline-none"
                  />
                </div>

                {/* Specialties Pill Row */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {DOCTOR_SPECIALTIES.map((spec) => (
                    <button
                      key={spec}
                      type="button"
                      onClick={() => setSelectedSpecialty(spec)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                        selectedSpecialty === spec
                          ? 'bg-[#008F83] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {spec}
                    </button>
                  ))}
                </div>
              </div>

              {/* Doctors Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[50vh] overflow-y-auto pr-1">
                {isLoadingDoctors ? <p className="col-span-full rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Loading doctor profiles…</p>
                  : doctorLoadError ? <div className="col-span-full rounded-xl border border-rose-200 bg-rose-50 p-5 text-center text-sm text-rose-800">{doctorLoadError}<button type="button" onClick={() => window.dispatchEvent(new CustomEvent('zestmed:catalog-change', { detail: { kind: 'doctors' } }))} className="ml-2 font-bold underline">Retry</button></div>
                    : !filteredDoctors.length ? <p className="col-span-full rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">No active doctor profiles are available for these filters.</p>
                      : filteredDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 hover:shadow-md hover:border-[#008F83]/50 transition flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-start gap-3">
                        <img
                          src={doc.avatar}
                          alt={doc.name}
                          className="w-13 h-13 rounded-2xl object-cover shrink-0 border border-slate-200"
                        />
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 group-hover:text-[#008F83] transition truncate">
                            {doc.name}
                          </h4>
                          <span className="text-[11px] font-semibold text-[#008F83] block truncate">
                            {doc.specialty}
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {doc.degree || 'Qualification not provided'}{doc.experience ? ` • ${doc.experience}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 text-xs text-slate-600 space-y-1">
                        <div className="flex items-center gap-1 truncate text-[11px]">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{doc.hospital}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] pt-1">
                          <span className="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md">
                            {doc.availableDays?.length ? doc.availableDays.join(', ') : 'Availability not provided'}
                          </span>
                          <span className="font-black text-slate-900">
                            ₹{doc.fee}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectDoctor(doc)}
                      className="mt-3 w-full py-2 bg-teal-50 hover:bg-[#008F83] text-[#008F83] hover:text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <span>Book Consultation</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
