import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Download, Edit, FlaskConical, Plus, Search, Stethoscope, Trash2, UploadCloud, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { archiveCatalogRecord, listCatalogRecords, saveCatalogRecord, uploadCatalogImage } from '../../services/catalogManagementService';
import { CATALOG_CSV_CONFIGS, buildCatalogExportCsv } from '../../utils/catalogCsv';
import {
  STANDARD_DISCOUNT_PERCENT,
  clampDiscountPercent,
  deriveOriginalMrpFromSellingPrice,
  recalculatePricingOnDiscountChange,
  recalculatePricingOnMrpChange,
} from '../../utils/pricing';
import CatalogCsvUploadModal from './CatalogCsvUploadModal';

const CONFIG = {
  doctors: {
    title: 'Doctor Directory', noun: 'Doctor', nameKey: 'name', photoKey: 'image_url',
    description: 'Manage the doctor profiles and appointment schedules shown to patients.',
    icon: Stethoscope,
    fields: [
      ['name', 'Doctor Name', 'text', true], ['specialty', 'Specialization', 'text', true],
      ['qualification', 'Qualifications', 'text', true], ['experience', 'Experience', 'text', true],
      ['mrp', 'Original Fee / MRP (₹)', 'number', true], ['fee', 'Consultation Fee / Selling Price (₹)', 'number', true],
      ['discount_percentage', 'Discount (%)', 'number'], ['hospital', 'Clinic / Hospital', 'text', true],
      ['opd_days', 'Available Days', 'text', true], ['opd_time', 'Appointment Schedule / Hours', 'text', true],
      ['available_slots', 'Bookable Time Slots (comma or line separated)', 'textarea'],
      ['phone', 'Contact Phone', 'tel'], ['email', 'Contact Email', 'email'],
      ['consultation_modes', 'Appointment Modes (comma separated)', 'text'], ['bio', 'Profile Details', 'textarea'],
    ],
  },
  surgery: {
    title: 'Surgery Package Catalog', noun: 'Surgery Package', nameKey: 'name', photoKey: 'image_url',
    description: 'Manage surgery packages, included care, and pricing available for new bookings.',
    icon: FlaskConical,
    fields: [
      ['name', 'Package Name', 'text', true], ['category', 'Category / Specialty', 'text', true],
      ['description', 'Description', 'textarea', true], ['included_services', 'Included Services (one per line)', 'textarea', true],
      ['mrp', 'MRP / Original Price (₹)', 'number', true], ['price', 'Selling Price (₹)', 'number', true],
      ['discount_percentage', 'Discount (%)', 'number'], ['hospital', 'Partner Hospital', 'text'],
      ['duration', 'Typical Stay / Duration', 'text'], ['availability', 'Availability Details', 'text'],
      ['slug', 'Page Slug', 'text'],
    ],
  },
  wellness: {
    title: 'Wellness Package Catalog', noun: 'Wellness Package', nameKey: 'name', photoKey: 'image_url',
    description: 'Manage wellness packages, included tests and services, and patient pricing.',
    icon: Activity,
    fields: [
      ['name', 'Package Name', 'text', true], ['category', 'Category', 'text', true],
      ['description', 'Description', 'textarea', true], ['included_services', 'Included Services / Tests (one per line)', 'textarea', true],
      ['mrp', 'MRP / Original Price (₹)', 'number', true], ['price', 'Selling Price (₹)', 'number', true],
      ['discount_percentage', 'Discount (%)', 'number'], ['total_tests_count', 'Included Service Count', 'number'],
      ['turnaround_time', 'Service / Report Duration', 'text'], ['availability', 'Availability Details', 'text'],
    ],
  },
  physiotherapy: {
    title: 'Physiotherapy Services', noun: 'Physiotherapy Service', nameKey: 'name', photoKey: 'image_url',
    description: 'Manage treatments, session details, assigned therapist information, and availability.',
    icon: Activity,
    fields: [
      ['name', 'Service Name', 'text', true], ['category', 'Treatment Category', 'text', true],
      ['description', 'Description', 'textarea', true], ['treatment_details', 'Treatment Details', 'textarea', true],
      ['session_duration', 'Session Duration', 'text', true], ['mrp', 'MRP / Original Price (₹)', 'number', true],
      ['price', 'Selling Price per Session (₹)', 'number', true], ['discount_percentage', 'Discount (%)', 'number'],
      ['therapist_name', 'Therapist Name', 'text'], ['therapist_qualification', 'Therapist Qualifications', 'text'],
      ['therapist_experience', 'Therapist Experience', 'text'], ['availability', 'Availability / Schedule', 'text', true],
      ['hospital', 'Clinic / Service Location', 'text'],
    ],
  },
};

const initialForm = (config) => Object.fromEntries(config.fields.map(([key]) => [key, '']));
const displayName = (record, config) => record?.[config.nameKey] || record?.title || record?.package_name || record?.service_name || 'Untitled';
const isActive = (record) => record?.is_active !== false && record?.is_active !== 0 && record?.archived_at == null;
const recordId = (record) => record?.id || record?.doctor_id || record?.package_code || record?.service_code;
const isAvailable = (record) => isActive(record) && record?.is_available !== false && record?.is_available !== 0 && String(record?.is_available).toLowerCase() !== 'false';

export default function CatalogManagementView({ kind }) {
  const config = CONFIG[kind];
  const { addToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deletingId, setDeletingId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(() => initialForm(CONFIG[kind]));
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [formError, setFormError] = useState('');
  const [csvUploadOpen, setCsvUploadOpen] = useState(false);

  useEffect(() => {
    setSearch('');
    setCategoryFilter('all');
  }, [kind]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listCatalogRecords(kind);
      setItems(rows.filter(isActive));
    } catch (error) {
      setItems([]);
      addToast(error.message || `Unable to load ${config.title.toLowerCase()}.`, 'error');
    } finally {
      setLoading(false);
    }
  }, [kind, config.title, addToast]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview('');
      return undefined;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...initialForm(config), discount_percentage: String(STANDARD_DISCOUNT_PERCENT) });
    setImageFile(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (record) => {
    setEditing(record);
    setFormError('');
    const next = initialForm(config);
    config.fields.forEach(([key]) => {
      const value = record[key];
      next[key] = Array.isArray(value) ? value.join('\n') : (value ?? '');
    });
    if (kind === 'doctors') {
      next.name = record.name || record.full_name || record.doctor_name || '';
      next.qualification = record.qualification || record.degree || '';
      next.fee = record.fee ?? record.consultation_fee ?? '';
      next.discount_percentage = record.discount_percentage ?? record.discount ?? STANDARD_DISCOUNT_PERCENT;
      next.mrp = record.mrp ?? deriveOriginalMrpFromSellingPrice(next.fee, next.discount_percentage);
      next.opd_days = record.opd_days || record.opdDays || '';
      next.opd_time = record.opd_time || record.opdTime || '';
      next.available_slots = Array.isArray(record.available_slots)
        ? record.available_slots.join('\n')
        : (record.available_slots || record.availableSlots || '');
    }
    next[config.photoKey] = record[config.photoKey] || record.image || record.avatar || '';
    next.is_available = record.is_available ?? true;
    if (kind === 'surgery' || kind === 'wellness') {
      next.name = record.name || record.package_name || record.title || '';
      next.discount_percentage = record.discount_percentage ?? record.discount ?? STANDARD_DISCOUNT_PERCENT;
      next.mrp = record.mrp ?? deriveOriginalMrpFromSellingPrice(next.price, next.discount_percentage);
      next.included_services = Array.isArray(record.included_services) ? record.included_services.join('\n') : (record.included_services || record.includes || record.tests || '');
    }
    if (kind === 'physiotherapy') {
      next.name = record.name || record.service_name || record.title || '';
      next.session_duration = record.session_duration || record.duration || '';
      next.price = record.price ?? record.fee ?? '';
      next.discount_percentage = record.discount_percentage ?? record.discount ?? STANDARD_DISCOUNT_PERCENT;
      next.mrp = record.mrp ?? deriveOriginalMrpFromSellingPrice(next.price, next.discount_percentage);
      next.treatment_details = record.treatment_details || record.details || '';
    }
    setForm(next);
    setImageFile(null);
    setModalOpen(true);
  };

  const setField = (key, value) => {
    setFormError('');
    setForm((current) => {
      const next = { ...current, [key]: value };
      const sellingKey = kind === 'doctors' ? 'fee' : 'price';
      if (key === 'mrp') {
        const calculated = recalculatePricingOnMrpChange(value, current.discount_percentage, STANDARD_DISCOUNT_PERCENT);
        next[sellingKey] = calculated.price === '' ? '' : String(calculated.price);
        next.discount_percentage = String(calculated.discount);
      } else if (key === 'discount_percentage') {
        const calculated = recalculatePricingOnDiscountChange(current.mrp, value);
        next.discount_percentage = calculated.discount === '' ? '' : String(calculated.discount);
        if (current.mrp !== '' && current.mrp !== null && current.mrp !== undefined) {
          next[sellingKey] = calculated.price === '' ? '' : String(calculated.price);
        }
      }
      return next;
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setFormError('');
    const required = config.fields.filter((field) => field[3]).map((field) => field[0]);
    const missing = required.find((key) => String(form[key] ?? '').trim() === '');
    if (missing) {
      const label = config.fields.find((field) => field[0] === missing)?.[1] || missing;
      setFormError(`${label} is required.`);
      return;
    }
    const amountFields = config.fields.filter((field) => field[2] === 'number').map((field) => field[0]);
    for (const key of amountFields) {
      if (form[key] !== '' && (!Number.isFinite(Number(form[key])) || Number(form[key]) < 0)) {
        setFormError(`${config.fields.find((field) => field[0] === key)?.[1]} must be zero or greater.`);
        return;
      }
      if (key === 'discount_percentage' && form[key] !== '' && Number(form[key]) > 100) {
        setFormError('Discount (%) must be between 0 and 100.');
        return;
      }
    }

    setSaving(true);
    try {
      const record = { ...(editing || {}), ...form };
      config.fields.forEach(([key, , type]) => {
        if (type === 'number') record[key] = form[key] === '' ? null : Number(form[key]);
      });
      if (['included_services', 'consultation_modes'].some((key) => key in record)) {
        for (const key of ['included_services', 'consultation_modes']) {
          if (key in record) record[key] = String(form[key] || '').split(/[,\n]/).map((part) => part.trim()).filter(Boolean);
        }
      }
      if (kind === 'doctors') {
        record.available_slots = String(form.available_slots || '').split(/[,;\n|]/).map((slot) => slot.trim()).filter(Boolean);
      }
      if (imageFile) record[config.photoKey] = await uploadCatalogImage(imageFile, kind);
      if (!editing && !record[config.photoKey]) record[config.photoKey] = record.image || '';
      record.is_active = true;
      record.is_available = typeof form.is_available === 'boolean'
        ? form.is_available
        : (editing ? editing.is_available !== false && editing.is_available !== 0 : true);
      if (kind === 'doctors') {
        record.specialization = record.specialty;
        record.qualification = record.qualification || record.degree;
        record.consultation_fee = Number(record.fee);
        record.discount = clampDiscountPercent(record.discount_percentage, STANDARD_DISCOUNT_PERCENT);
        record.discount_percentage = record.discount;
        record.experience_years = Number.parseInt(record.experience, 10) || record.experience;
        record.opdDays = record.opd_days;
        record.opdTime = record.opd_time;
      } else {
        record.package_type = kind;
        record.package_name = record.name;
        record.title = record.name;
        record.image = record[config.photoKey];
        record.includes = record.included_services;
        record.discount = clampDiscountPercent(record.discount_percentage, 0);
        record.discount_percentage = record.discount;
        if (kind === 'wellness') record.tests = record.included_services;
      }
      if (kind === 'physiotherapy') {
        record.service_name = record.name;
        record.title = record.name;
        record.image = record[config.photoKey];
        record.duration = record.session_duration;
        record.fee = Number(record.price);
      }
      const saved = await saveCatalogRecord(kind, record, editing?.id || editing?.doctor_id || editing?.package_code || editing?.service_code || null);
      setItems((current) => editing
        ? current.map((item) => String(recordId(item)) === String(recordId(saved)) ? saved : item)
        : [saved, ...current]);
      addToast(`${config.noun} ${editing ? 'updated' : 'added'} successfully.`, 'success');
      setModalOpen(false);
    } catch (error) {
      const message = error.message || `Unable to save ${config.noun.toLowerCase()}.`;
      setFormError(message);
      addToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestDelete = (record) => {
    if (deletingId) return;
    const id = recordId(record);
    if (!id) {
      addToast(`Unable to identify ${config.noun.toLowerCase()} record for deletion.`, 'error');
      return;
    }
    setDeleteTarget({
      record,
      id: String(id),
      name: displayName(record, config),
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingId) return;
    const { id, name } = deleteTarget;
    setDeletingId(id);
    try {
      await archiveCatalogRecord(kind, id, { permanent: kind === 'doctors' });
      setItems((current) => current.filter((item) => String(recordId(item)) !== id));
      setDeleteTarget(null);
      try {
        const refreshed = await listCatalogRecords(kind);
        setItems(refreshed.filter(isActive));
      } catch {}
      addToast(`${config.noun} "${name}" deleted successfully.`, 'success');
    } catch (error) {
      addToast(error?.message || `Unable to delete ${config.noun.toLowerCase()}. Please try again.`, 'error');
    } finally {
      setDeletingId('');
    }
  };

  const handleExportCsv = async () => {
    try {
      const cfg = CATALOG_CSV_CONFIGS[kind];
      let sourceRecords = items;
      if (!Array.isArray(sourceRecords) || sourceRecords.length === 0) {
        const fetched = await listCatalogRecords(kind);
        sourceRecords = fetched.filter(isActive);
        if (sourceRecords.length > 0) setItems(sourceRecords);
      }
      if (!sourceRecords || sourceRecords.length === 0) {
        addToast(`No ${config.noun.toLowerCase()} records available to export.`, 'info');
        return;
      }
      const csvString = buildCatalogExportCsv(kind, sourceRecords);
      const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', cfg.fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      addToast(`Exported ${sourceRecords.length} ${config.noun.toLowerCase()} records to ${cfg.fileName}`, 'success');
    } catch (error) {
      addToast(error?.message || `Failed to export ${config.noun.toLowerCase()} CSV.`, 'error');
    }
  };

  const categoryOptions = useMemo(() => {
    const vals = items
      .map((item) => String(item.specialty || item.category || item.service_type || '').trim())
      .filter(Boolean);
    return Array.from(new Set(vals));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all') {
        const catVal = String(item.specialty || item.category || item.service_type || '').trim().toLowerCase();
        if (catVal !== categoryFilter.toLowerCase() && !catVal.includes(categoryFilter.toLowerCase())) {
          return false;
        }
      }
      if (!q) return true;
      return [
        displayName(item, config),
        item.specialty,
        item.category,
        item.qualification,
        item.description,
        item.treatment_details,
        item.hospital,
        item.opd_days,
        item.opdDays,
        item.duration,
        item.session_duration,
        item.turnaround_time,
        item.availability,
      ].some((value) => String(value || '').toLowerCase().includes(q));
    });
  }, [items, config, search, categoryFilter]);

  if (!config) return null;
  const Icon = config.icon;

  return (
    <section className="space-y-4 sm:space-y-6">
      {/* Header Row Card (matches Medicine & Lab Test single-line header styling) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-900">
            <Icon className="h-6 w-6 text-[#14B8A6] shrink-0" />
            <span>{config.title}</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500">{config.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold transition inline-flex items-center justify-center text-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setCsvUploadOpen(true)}
            className="bg-teal-50 hover:bg-teal-100 text-[#008F83] border border-teal-200/80 px-4 py-2.5 rounded-xl text-xs font-bold transition inline-flex items-center justify-center text-center gap-2 shrink-0 shadow-xs cursor-pointer whitespace-nowrap"
          >
            <UploadCloud className="w-4 h-4 shrink-0" />
            <span>Upload CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="bg-[#14B8A6] hover:bg-[#0d9488] text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition inline-flex items-center justify-center text-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add {config.noun}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar Card (matches Medicine & Lab Test layout) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-100 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${config.noun.toLowerCase()}, category or details...`}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-[#14B8A6]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <span className="text-xs text-slate-500 font-semibold shrink-0 whitespace-nowrap">
            {kind === 'doctors' ? 'Specialty:' : 'Category:'}
          </span>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="w-full sm:w-auto min-w-[200px] max-w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer"
          >
            <option value="all">All ({items.length})</option>
            {categoryOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        {loading ? <div className="p-10 text-center text-sm font-semibold text-slate-500">Loading catalog…</div> : filteredItems.length === 0 ? <div className="p-10 text-center text-sm font-semibold text-slate-500">No active {config.noun.toLowerCase()} records match your filter.</div> : (
          <div className="w-full overflow-x-auto lg:overflow-x-visible">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 font-bold">
                <tr>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">{config.noun}</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">{kind === 'doctors' ? 'Specialty' : 'Category'}</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">{kind === 'doctors' ? 'Qualifications' : 'Details'}</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">{kind === 'doctors' ? 'OPD Schedule' : 'Schedule / Duration'}</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">{kind === 'doctors' ? 'Fee (₹)' : 'Price (₹)'}</th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Availability</th>
                  <th className="py-3 px-3 font-bold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const categoryLabel = item.specialty || item.category || item.service_type || 'General';
                  const detailText = item.qualification || item.description || item.treatment_details || '—';
                  const scheduleText = item.opd_days || item.opdDays || item.session_duration || item.duration || item.turnaround_time || item.availability || '—';
                  const itemName = displayName(item, config);
                  return (
                    <tr key={item.id || item.doctor_id || item.package_code || item.service_code} className="hover:bg-slate-50/50 transition">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 flex items-center justify-center">
                            {item[config.photoKey] || item.image || item.avatar ? (
                              <img src={item[config.photoKey] || item.image || item.avatar} alt={itemName} className="h-full w-full object-cover" />
                            ) : (
                              <Icon className="h-4 w-4 text-teal-700" />
                            )}
                          </div>
                          <span title={itemName} className="font-bold text-slate-900 truncate max-w-[140px] xl:max-w-[190px]">{itemName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span title={categoryLabel} className="inline-block bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-medium truncate max-w-[145px] xl:max-w-[180px] align-middle">
                          {categoryLabel}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600" title={detailText}>
                        <div className="truncate max-w-[145px] xl:max-w-[200px]">{detailText}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-500" title={scheduleText}>
                        <div className="truncate max-w-[125px] xl:max-w-[165px]">{scheduleText}</div>
                      </td>
                      <td className="py-3 px-3 font-black text-slate-900 whitespace-nowrap">
                        ₹{Number(item.price ?? item.fee ?? item.consultation_fee ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                          isAvailable(item) ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {isAvailable(item) ? 'Available' : 'Unavailable'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-[#14B8A6] hover:text-white transition inline-flex items-center justify-center text-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Edit className="h-3 w-3 shrink-0" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDelete(item)}
                            disabled={Boolean(deletingId)}
                            title={`Delete ${config.noun}`}
                            aria-label={`Delete ${displayName(item, config)}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-wait disabled:opacity-50 transition inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="catalog-editor-title" className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4"><div><h3 id="catalog-editor-title" className="font-black text-slate-900">{editing ? 'Edit' : 'Add'} {config.noun}</h3><p className="mt-0.5 text-xs text-slate-500">Required details are marked by the form validation.</p></div><button type="button" onClick={() => setModalOpen(false)} disabled={saving} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button></div>
          <form onSubmit={handleSave} className="space-y-4 p-5">
            {formError && <div role="alert" aria-live="polite" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{formError}</div>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {config.fields.map(([key, label, type, isRequired]) => {
                const isSellingPriceField =
                  (key === 'fee' && kind === 'doctors') ||
                  (key === 'price' && kind !== 'doctors');
                const isDiscountField = key === 'discount_percentage';
                return (
                  <label key={key} className={`space-y-1 text-xs font-bold text-slate-700 ${type === 'textarea' ? 'sm:col-span-2' : ''}`}>
                    <span>{label}{isRequired ? ' *' : ''}</span>
                    {type === 'textarea' ? (
                      <textarea required={Boolean(isRequired)} rows={key === 'description' ? 3 : 2} value={form[key]} onChange={(event) => setField(key, event.target.value)} className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-[#14B8A6]" />
                    ) : (
                      <input
                        required={Boolean(isRequired)}
                        type={type}
                        readOnly={isSellingPriceField}
                        min={type === 'number' ? 0 : undefined}
                        max={isDiscountField ? 100 : undefined}
                        step={type === 'number' ? 'any' : undefined}
                        value={form[key]}
                        onChange={(event) => setField(key, event.target.value)}
                        title={
                          isSellingPriceField
                            ? 'Automatically calculated from MRP and Discount (%)'
                            : isDiscountField
                              ? 'Enter discount percentage (0–100) to calculate selling price from MRP'
                              : undefined
                        }
                        className={`w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none focus:border-[#14B8A6] ${
                          isSellingPriceField ? 'bg-slate-50' : 'bg-white'
                        }`}
                      />
                    )}
                  </label>
                );
              })}
              <label className="space-y-1 text-xs font-bold text-slate-700"><span>Profile / Package Image (JPG, PNG, WebP; max 10 MB)</span><span className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2"><UploadCloud className="h-4 w-4 text-teal-700" /><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] || null)} className="min-w-0 flex-1 text-[11px] font-medium" /></span><input type="text" value={form[config.photoKey] || ''} onChange={(event) => setField(config.photoKey, event.target.value)} placeholder="Or enter an existing image URL" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-[#14B8A6]" />{(imagePreview || form[config.photoKey]) && <img src={imagePreview || form[config.photoKey]} alt="Selected catalog" className="mt-2 h-20 w-20 rounded-xl border border-slate-200 bg-slate-50 object-cover" />}</label>
              {editing && <label className="flex items-center gap-2 self-end pb-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={form.is_available !== false && form.is_available !== 'false'} onChange={(event) => setField('is_available', event.target.checked)} className="accent-teal-700" />Available for new bookings</label>}
            </div>
            <div className="sticky bottom-0 z-10 flex flex-col-reverse justify-end gap-2 border-t border-slate-100 bg-white/95 pt-4 pb-1 backdrop-blur-sm sm:flex-row"><button type="button" onClick={() => setModalOpen(false)} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center text-center cursor-pointer">Cancel</button><button type="submit" disabled={saving} className="rounded-xl bg-[#14B8A6] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#0d9488] disabled:cursor-wait disabled:opacity-60 inline-flex items-center justify-center text-center cursor-pointer">{saving ? 'Saving…' : editing ? `Save ${config.noun}` : `Add ${config.noun}`}</button></div>
          </form>
        </div>
      </div>}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingId) setDeleteTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="catalog-delete-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="catalog-delete-title" className="text-base font-black text-slate-900">
                  Delete {config.noun}
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Are you sure you want to delete <strong className="text-slate-900">{deleteTarget.name}</strong>? This will permanently remove the {config.noun.toLowerCase()} from the directory and patient booking listings while preserving existing bookings and payment records.
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingId ? 'Deleting…' : `Delete ${config.noun}`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {csvUploadOpen && (
        <CatalogCsvUploadModal
          isOpen={csvUploadOpen}
          onClose={() => setCsvUploadOpen(false)}
          kind={kind}
          existingItems={items}
          saveRecord={saveCatalogRecord}
          onImportComplete={refresh}
        />
      )}
    </section>
  );
}
