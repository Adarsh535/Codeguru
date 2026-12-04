/**
 * ============================================================================
 * CONTROLLER LAYER: LEADS MANAGEMENT CONTROLLER (useLeadsController.js)
 * ============================================================================
 * Custom hook containing business logic, event listeners, state orchestration,
 * and data flow between UI Views and leadModel.
 */

import { useState, useEffect, useCallback } from 'react';
import { leadModel } from '../models/leadModel';
import { realtimeAdminService } from '../services/realtimeAdminService';

export function useLeadsController(isAuthenticated = true) {
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState({
    totalLeads: 0,
    todayCount: 0,
    newCount: 0,
    enrolledCount: 0,
    conversionRate: 0,
    courseCounts: {}
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteModalLead, setDeleteModalLead] = useState(null);

  // Fetch leads data and compute statistical metrics
  const loadData = useCallback(async () => {
    const fetchedLeads = await leadModel.getLeads();
    const fetchedStats = leadModel.getStats(fetchedLeads);
    setLeads(fetchedLeads);
    setStats(fetchedStats);
  }, []);

  // Sync background polling and cross-tab storage events
  useEffect(() => {
    if (isAuthenticated) {
      loadData();

      const handleSync = () => {
        loadData();
      };

      // Live updates come over SSE ('leads_updated'); realtimeAdminService also
      // fires 'all' every 60s and on window focus as a fallback. (The old
      // 1.5-second polling flooded the API when several staff were logged in.)
      const unsubscribeRealtime = realtimeAdminService.subscribe('leads_updated', handleSync);
      const unsubscribeRealtimeAll = realtimeAdminService.subscribe('all', handleSync);

      window.addEventListener('storage', handleSync);
      window.addEventListener('codeguru_lead_added', handleSync);
      window.addEventListener('codeguru_refresh_leads', handleSync);
      window.addEventListener('codeguru_refresh_enrollments', handleSync);
      window.addEventListener('codeguru_refresh_all', handleSync);

      return () => {
        unsubscribeRealtime();
        unsubscribeRealtimeAll();
        window.removeEventListener('storage', handleSync);
        window.removeEventListener('codeguru_lead_added', handleSync);
        window.removeEventListener('codeguru_refresh_leads', handleSync);
        window.removeEventListener('codeguru_refresh_enrollments', handleSync);
        window.removeEventListener('codeguru_refresh_all', handleSync);
      };
    }
  }, [isAuthenticated, loadData]);

  // Action Controller: Update lead status
  const handleUpdateStatus = async (id, newStatus) => {
    await leadModel.updateStatus(id, newStatus);
    await loadData();
  };

  // Action Controller: Open Delete Modal
  const handleDeleteLead = (id, leadObj) => {
    const target = leadObj || leads.find(l => l.id === id) || { id };
    setDeleteModalLead(target);
  };

  // Action Controller: Confirm & execute lead deletion
  const confirmDeleteLead = async () => {
    if (!deleteModalLead) return;
    await leadModel.deleteLead(deleteModalLead.id);
    setDeleteModalLead(null);
    await loadData();
  };

  // Action Controller: Add new lead inquiry
  const handleAddLead = async (leadData) => {
    await leadModel.addLead(leadData);
    await loadData();
  };

  return {
    leads,
    stats,
    searchQuery,
    setSearchQuery,
    deleteModalLead,
    setDeleteModalLead,
    loadData,
    handleUpdateStatus,
    handleDeleteLead,
    confirmDeleteLead,
    handleAddLead
  };
}
