import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useStaffAuth } from '../context/StaffAuthContext';

const rolesForPortal = {
  admin: new Set(['admin', 'administrator', 'super admin', 'super administrator', 'site admin']),
  lab: new Set(['lab executive', 'lab staff', 'lab']),
};

const normalizeRole = (role) => String(role || '').trim().toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ');

export default function StaffProtectedRoute({ role, loginPath, children }) {
  const { user, isLoading } = useStaffAuth();
  const location = useLocation();

  if (isLoading) {
    return <div className="h-screen flex items-center justify-center bg-[#F4F7FB] text-[#007A64] font-semibold">Verifying secure staff session…</div>;
  }

  if (!user || !rolesForPortal[role]?.has(normalizeRole(user.role))) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`${loginPath}?redirect=${encodeURIComponent(returnTo)}`} replace />;
  }

  return children;
}
