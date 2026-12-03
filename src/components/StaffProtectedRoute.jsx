import React, { useEffect } from 'react';
import { useStaffAuth } from '../context/StaffAuthContext';

const rolesForPortal = {
  admin: new Set(['admin', 'administrator', 'super admin', 'super administrator', 'site admin']),
  lab: new Set(['lab executive', 'lab staff', 'lab']),
};

const normalizeRole = (role) => String(role || '').trim().toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ');

export default function StaffProtectedRoute({ role, children }) {
  const { user, isLoading, ensurePortalSession } = useStaffAuth();
  const hasPortalRole = Boolean(user && rolesForPortal[role]?.has(normalizeRole(user.role)));

  useEffect(() => {
    if (!hasPortalRole) {
      ensurePortalSession(role);
    }
  }, [role, hasPortalRole, ensurePortalSession]);

  if (isLoading || !hasPortalRole) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F4F7FB] text-[#007A64] font-semibold">
        {role === 'admin' ? 'Loading Admin Dashboard…' : 'Loading Lab Executive Dashboard…'}
      </div>
    );
  }

  return children;
}
