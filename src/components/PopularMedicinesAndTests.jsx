// src/components/PopularMedicinesAndTests.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { 
  Pill, FlaskConical, ShoppingCart, Calendar, 
  ArrowRight, Droplet, Activity, ShieldCheck, HeartPulse 
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { enforceAuth } from '../utils/authGuard';
import { getSynchronizedMedicines, fetchSynchronizedMedicines } from '../services/medicineService';
import { getSynchronizedLabTests, fetchSynchronizedLabTests } from '../services/labTestService';
import {
  selectPopularMedicines,
  selectPopularLabTests,
  formatCatalogAmount,
  formatDiscountLabel,
} from '../utils/popularCatalog';

export default function PopularMedicinesAndTests({ onSelectProduct, onSelectTest, onSelectPackage, onBookTest }) {
  const { addItem } = useCart();
  const { addToast } = useToast();
  const { user, openAuth } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [medicinesList, setMedicinesList] = useState(() => getSynchronizedMedicines());
  const [testsList, setTestsList] = useState(() => getSynchronizedLabTests());

  useEffect(() => {
    let isMounted = true;

    fetchSynchronizedMedicines().then((liveMeds) => {
      if (isMounted && Array.isArray(liveMeds) && liveMeds.length > 0) {
        setMedicinesList(liveMeds);
      }
    }).catch(() => {});

    fetchSynchronizedLabTests().then((liveTests) => {
      if (isMounted && Array.isArray(liveTests) && liveTests.length > 0) {
        setTestsList(liveTests);
      }
    }).catch(() => {});

    const handleMedsSync = () => {
      setMedicinesList(getSynchronizedMedicines());
    };
    const handleTestsSync = () => {
      setTestsList(getSynchronizedLabTests());
    };
    const handleStorageSync = () => {
      setMedicinesList(getSynchronizedMedicines());
      setTestsList(getSynchronizedLabTests());
    };

    window.addEventListener('zestmed_medicines_updated', handleMedsSync);
    window.addEventListener('zestmed_lab_tests_updated', handleTestsSync);
    window.addEventListener('storage', handleStorageSync);
    return () => {
      isMounted = false;
      window.removeEventListener('zestmed_medicines_updated', handleMedsSync);
      window.removeEventListener('zestmed_lab_tests_updated', handleTestsSync);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  const popularMedicines = useMemo(
    () => selectPopularMedicines(medicinesList, 3),
    [medicinesList]
  );

  const popularTests = useMemo(
    () => selectPopularLabTests(testsList, 3),
    [testsList]
  );

  const checkupPackages = [
    {
      id: 'pkg-basic-checkup',
      name: 'Basic Health Checkup',
      price: 999,
      mrp: 1499,
      type: 'package'
    },
    {
      id: 'pkg-complete-body',
      name: 'Complete Body Checkup',
      price: 1999,
      mrp: 2999,
      type: 'package'
    },
    {
      id: 'pkg-diabetes-screening',
      name: 'Diabetes Screening',
      price: 799,
      mrp: 1199,
      type: 'package'
    },
    {
      id: 'pkg-womens-health',
      name: "Women's Health Package",
      price: 1299,
      mrp: 1999,
      type: 'package'
    },
    {
      id: 'pkg-senior-citizen',
      name: 'Senior Citizen Health Package',
      price: 1699,
      mrp: 2499,
      type: 'package'
    }
  ];

  const handleAddToCart = (item, e) => {
    e.stopPropagation();
    if (!user) {
      enforceAuth({
        user,
        navigate,
        location,
        openAuth,
        toastMessage: 'Please login to add medicines to your cart',
        pendingAction: { type: 'add_to_cart', item, itemType: 'medicine' },
        addToast
      });
      return;
    }
    addItem(item, 'medicine');
  };

  const handleBookTest = (test, e) => {
    e.stopPropagation();
    const itemData = {
      ...test,
      type: 'diagnostic',
      price: test.price,
      name: test.name
    };
    if (!user) {
      enforceAuth({
        user,
        navigate,
        location,
        openAuth,
        toastMessage: 'Please login to book lab tests',
        pendingAction: onBookTest
          ? { type: 'popular_book_test', test: itemData }
          : { type: 'add_to_cart', item: itemData, itemType: 'diagnostic' },
        addToast
      });
      return;
    }
    if (onBookTest) {
      onBookTest(itemData);
      return;
    }
    addItem(itemData, 'diagnostic');
  };

  const handleSelectPackage = (pkg) => {
    if (onSelectPackage) {
      onSelectPackage(pkg);
    } else {
      navigate('/packages');
    }
  };

  return (
    <section className="py-8 sm:py-10 bg-white w-full min-w-full">
      <div className="w-full max-w-full px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 space-y-6 sm:space-y-8">
        
        {/* ROW 1: Popular Medicines & Popular Diagnostic Tests (Side-by-Side) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          
          {/* Box 1: Popular Medicines */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col justify-between">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 text-[#008F83] flex items-center justify-center shrink-0">
                  <Pill className="w-4 h-4" />
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Popular Medicines
                </h3>
              </div>
              <Link
                to="/medicines"
                className="text-xs sm:text-sm font-bold text-[#008F83] hover:text-[#007a70] flex items-center gap-1 group transition"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>

            {/* 3 Medicine Product Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {popularMedicines.map((med) => (
                  <div
                    key={med.id}
                    onClick={() => onSelectProduct && onSelectProduct(med)}
                    className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-col justify-between hover:shadow-md hover:border-[#008F83]/40 transition cursor-pointer relative group"
                  >
                    {/* Image */}
                    <div className="w-full h-24 rounded-xl overflow-hidden bg-slate-50 flex items-center justify-center mb-2.5">
                      {med.image ? (
                        <img
                          src={med.image}
                          alt={med.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                    </div>

                    {/* Content */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-xs sm:text-sm text-slate-900 leading-snug line-clamp-1">
                        {med.name}
                      </h4>
                      <p className="text-[11px] font-medium text-slate-500 line-clamp-1">
                        {med.packing || med.pack || med.packSize || ''}
                      </p>
                      
                      {/* Price & Discount */}
                      <div className="flex items-baseline gap-1.5 pt-1">
                        <span className="font-extrabold text-sm text-slate-900">
                          ₹{formatCatalogAmount(med.price)}
                        </span>
                        <span className="line-through text-xs text-slate-400 font-medium">
                          ₹{formatCatalogAmount(med.mrp)}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60 ml-auto">
                          {formatDiscountLabel(med)}
                        </span>
                      </div>
                    </div>

                    {/* Add to Cart CTA */}
                    <button
                      type="button"
                      onClick={(e) => handleAddToCart(med, e)}
                      className="w-full mt-3 bg-[#008F83] hover:bg-[#007a70] text-white py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Add to Cart</span>
                    </button>
                  </div>
              ))}
            </div>
          </div>

          {/* Box 2: Popular Diagnostic Tests */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col justify-between">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-50 text-[#008F83] flex items-center justify-center shrink-0">
                  <FlaskConical className="w-4 h-4" />
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Popular Diagnostic Tests
                </h3>
              </div>
              <Link
                to="/diagnostics"
                className="text-xs sm:text-sm font-bold text-[#008F83] hover:text-[#007a70] flex items-center gap-1 group transition"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>

            {/* 3 Diagnostic Test Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {popularTests.map((test) => (
                  <div
                    key={test.id}
                    onClick={() => onSelectTest && onSelectTest(test)}
                    className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-col justify-between hover:shadow-md hover:border-[#008F83]/40 transition cursor-pointer relative group text-center"
                  >
                    {/* Diagnostic Test Image */}
                    <div className="w-full h-24 rounded-xl overflow-hidden bg-[#F1F5F9] flex items-center justify-center mb-2.5">
                      {test.image ? (
                        <img
                          src={test.image}
                          alt={test.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                    </div>

                    {/* Content */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-xs sm:text-sm text-slate-900 leading-snug min-h-[38px] flex items-center justify-center">
                        {test.name}
                      </h4>
                      
                      {/* Price & Discount */}
                      <div className="flex items-baseline justify-between gap-1 pt-1">
                        <div className="flex items-baseline gap-1">
                          <span className="font-extrabold text-sm text-slate-900">
                            ₹{formatCatalogAmount(test.price)}
                          </span>
                          <span className="line-through text-xs text-slate-400 font-medium">
                            ₹{formatCatalogAmount(test.mrp)}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60">
                          {formatDiscountLabel(test)}
                        </span>
                      </div>
                    </div>

                    {/* Book Now CTA */}
                    <button
                      type="button"
                      onClick={(e) => handleBookTest(test, e)}
                      className="w-full mt-3 bg-[#008F83] hover:bg-[#007a70] text-white py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Book Now</span>
                    </button>
                  </div>
              ))}
            </div>
          </div>

        </div>

      </div>
    </section>
  );
}
