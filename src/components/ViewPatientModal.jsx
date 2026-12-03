// src/components/ViewPatientModal.jsx
import React, { useMemo } from 'react';
import { X, User, MapPin, CheckCircle2, Calendar, ShoppingCart, ShieldCheck, Edit3 } from 'lucide-react';

const formatOrderItemsList = (items) => {
  if (Array.isArray(items) && items.length > 0) {
    return items.map((it, idx) => {
      if (it == null) return `Medicine #${idx + 1}`;
      if (typeof it !== 'object') return String(it);
      const name = it.name || it.medicineName || it.title || 'Medicine';
      const qty = it.quantity ?? 1;
      return `${name} x ${qty}`;
    });
  }
  if (typeof items === 'string' && items.trim()) {
    return [items.trim()];
  }
  return ['Prescription Medicines'];
};

export default function ViewPatientModal({
  isOpen = true,
  onClose,
  patient,
  onEdit,
  serviceBookings = [],
  medicineOrders = []
}) {
  const safeBookings = useMemo(
    () => (Array.isArray(serviceBookings) ? serviceBookings : []),
    [serviceBookings]
  );
  const safeOrders = useMemo(
    () => (Array.isArray(medicineOrders) ? medicineOrders : []),
    [medicineOrders]
  );

  if (!isOpen || !patient) return null;

  const displayBookingsCount = Math.max(Number(patient.bookingsCount || 0), safeBookings.length);
  const displayOrdersCount = Math.max(Number(patient.ordersCount || 0), safeOrders.length);

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-modal border border-slate-200 overflow-hidden z-10 my-4 sm:my-8 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center font-bold">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Patient Record</h3>
              <p className="text-[11px] text-teal-400 font-mono">UHID: {patient.id}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 text-xs overflow-y-auto">
          {/* Header Card */}
          <div className="flex items-center justify-between bg-slate-50 p-4 rounded-2xl border border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-[#14B8A6] font-black text-lg flex items-center justify-center">
                {patient.name?.charAt(0) || 'P'}
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">{patient.name}</h4>
                <p className="text-slate-500 font-mono text-[11px] mt-0.5">{patient.phone}</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 border border-emerald-200">
              {patient.status || 'Active'}
            </span>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-3 bg-white p-4 rounded-2xl border border-slate-200 text-slate-700">
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Assam City / District</span>
              <span className="font-semibold text-slate-900 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#14B8A6]" />
                {patient.city}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Registration Status</span>
              <span className="font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Verified Citizen Record
              </span>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Bookings</span>
              <span className="font-bold text-teal-700 text-sm flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {displayBookingsCount} Bookings
              </span>
            </div>
            <div className="pt-2 border-t border-slate-100">
              <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Medicine Orders</span>
              <span className="font-bold text-sky-700 text-sm flex items-center gap-1">
                <ShoppingCart className="w-3.5 h-3.5" />
                {displayOrdersCount} Orders
              </span>
            </div>
          </div>

          {/* Service Bookings Across All 5 Categories */}
          <div className="bg-slate-50/80 rounded-2xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#14B8A6]" />
                <span>Bookings ({safeBookings.length})</span>
              </h5>
              <span className="text-[10px] text-slate-500">
                Lab Tests, Wellness, Surgery, Physiotherapy &amp; Doctor Appointments
              </span>
            </div>

            {safeBookings.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">No service bookings recorded for this patient.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {safeBookings.map((b, idx) => (
                  <div
                    key={b.bookingRef || b.id || idx}
                    className="bg-white rounded-xl border border-slate-200/80 p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                          {b.serviceLabel || 'Service'}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">{b.bookingRef || b.id}</span>
                      </div>
                      <div className="font-bold text-slate-900 mt-1 truncate">{b.title || b.testName || b.doctorName}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {b.dateLabel || b.date || 'Scheduled'}{b.timeLabel ? ` · ${b.timeLabel}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-slate-900 font-mono">₹{b.amount || 0}</div>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {b.status || 'Confirmed'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Medicine Orders Section */}
          <div className="bg-slate-50/80 rounded-2xl border border-slate-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <ShoppingCart className="w-3.5 h-3.5 text-sky-600" />
                <span>Medicine Orders ({safeOrders.length})</span>
              </h5>
              <span className="text-[10px] text-slate-500">Pharmacy purchases only</span>
            </div>

            {safeOrders.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">No medicine orders recorded for this patient.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {safeOrders.map((o, idx) => {
                  const itemsList = formatOrderItemsList(o.items);
                  const payLabel = o.paymentStatus || o.paymentMethod || 'Paid Online';
                  return (
                    <div
                      key={o.orderId || o.id || idx}
                      className="bg-white rounded-xl border border-slate-200/80 p-2.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold text-slate-700">{o.orderId || o.id}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                            {payLabel}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900 mt-1 break-words">{itemsList.join(', ')}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Customer: {o.customer || o.patientName || patient.name}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-black text-slate-900 font-mono">₹{o.total || o.totalAmount || 0}</div>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {o.status || 'Processing'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 p-3 bg-teal-50/60 rounded-xl border border-teal-100 text-teal-900 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-[#14B8A6] shrink-0" />
            <span>Health ID is synchronized with Assam Central Health Registry &amp; Electronic Health Records (EHR).</span>
          </div>

          {/* Bottom Actions */}
          <div className="pt-3 flex justify-between items-center border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(patient);
              }}
              className="px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#14B8A6] font-bold text-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Patient</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
