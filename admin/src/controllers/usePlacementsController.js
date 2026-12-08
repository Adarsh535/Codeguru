/**
 * ============================================================================
 * CONTROLLER LAYER: PLACEMENTS MANAGER CONTROLLER (usePlacementsController.js)
 * ============================================================================
 * Custom hook handling business logic for Student Placement Records.
 */

import { useState, useEffect, useCallback } from 'react';
import { adminCmsModel } from '../models/adminCmsModel';

export function usePlacementsController() {
  const [placements, setPlacements] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPlacementId, setEditingPlacementId] = useState(null);
  const [uploadingStudent, setUploadingStudent] = useState(false);
  const [uploadingCompany, setUploadingCompany] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    company: '',
    package: '',
    role: 'Software Engineer',
    photo: '',
    companyLogo: '',
    college: ''
  });

  const loadPlacements = useCallback(async () => {
    const data = await adminCmsModel.getPlacements();
    setPlacements(Array.isArray(data) ? data : []);
  }, []);

  useEffect(() => {
    loadPlacements();
    const handleRefresh = () => loadPlacements();

    window.addEventListener('codeguru_refresh_all', handleRefresh);
    window.addEventListener('codeguru_refresh_placements', handleRefresh);
    window.addEventListener('focus', handleRefresh);

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadPlacements();
      }
    }, 60000); // realtime events refresh it at once; this is only a fallback

    return () => {
      clearInterval(interval);
      window.removeEventListener('codeguru_refresh_all', handleRefresh);
      window.removeEventListener('codeguru_refresh_placements', handleRefresh);
      window.removeEventListener('focus', handleRefresh);
    };
  }, [loadPlacements]);

  const handleOpenAddModal = () => {
    setEditingPlacementId(null);
    setFormData({
      name: '',
      company: '',
      package: '',
      role: 'Software Engineer',
      photo: '',
      companyLogo: '',
      college: '',
      isActive: true
    });
    setShowAddModal(true);
  };

  const handleEditPlacement = (item) => {
    setEditingPlacementId(item._id || item.id);
    setFormData({
      name: item.name || item.studentName || '',
      company: item.company || '',
      package: item.package || '',
      role: item.role || 'Software Engineer',
      photo: item.photo || item.avatarUrl || '',
      companyLogo: item.companyLogo || '',
      college: item.college || '',
      isActive: item.isActive !== false && !item.isHidden
    });
    setShowAddModal(true);
  };

  const handleStudentPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingStudent(true);
    const url = await adminCmsModel.uploadFile(file);
    if (url) {
      setFormData(prev => ({ ...prev, photo: url }));
    } else {
      alert('Failed to upload student photo to Cloudinary.');
    }
    setUploadingStudent(false);
  };

  const handleCompanyLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCompany(true);
    const url = await adminCmsModel.uploadFile(file);
    if (url) {
      setFormData(prev => ({ ...prev, companyLogo: url }));
    } else {
      alert('Failed to upload company logo to Cloudinary.');
    }
    setUploadingCompany(false);
  };

  const handleToggleVisibility = async (item) => {
    const id = item._id || item.id;
    const currentlyActive = item.isActive !== false && !item.isHidden;
    const newIsActive = !currentlyActive;
    const payload = {
      ...item,
      isActive: newIsActive,
      isHidden: !newIsActive
    };
    await adminCmsModel.updatePlacement(id, payload);
    await loadPlacements();
    window.dispatchEvent(new Event('codeguru_refresh_all'));
    window.dispatchEvent(new Event('codeguru_refresh_placements'));
  };

  const handleCreatePlacement = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.company || !formData.package) {
      alert('Please fill student name, company, and package details!');
      return;
    }

    const payload = {
      name: formData.name,
      studentName: formData.name,
      company: formData.company,
      companyLogo: formData.companyLogo || '',
      role: formData.role || 'Software Engineer',
      package: formData.package,
      photo: formData.photo || '',
      college: formData.college || 'CodeGuru Academy',
      isActive: formData.isActive !== false,
      isHidden: !formData.isActive
    };

    let result = null;
    if (editingPlacementId) {
      result = await adminCmsModel.updatePlacement(editingPlacementId, payload);
    } else {
      result = await adminCmsModel.addPlacement(payload);
    }

    if (result) {
      await loadPlacements();
      setShowAddModal(false);
      setEditingPlacementId(null);
      setFormData({
        name: '',
        company: '',
        package: '',
        role: 'Software Engineer',
        photo: '',
        companyLogo: '',
        college: '',
        isActive: true
      });
      window.dispatchEvent(new Event('codeguru_refresh_all'));
    }
  };

  const handleDeletePlacement = async (id) => {
    if (window.confirm('Are you sure you want to delete this placement record?')) {
      await adminCmsModel.deletePlacement(id);
      await loadPlacements();
      window.dispatchEvent(new Event('codeguru_refresh_all'));
    }
  };

  return {
    placements,
    showAddModal,
    setShowAddModal,
    editingPlacementId,
    handleOpenAddModal,
    handleEditPlacement,
    uploadingStudent,
    uploadingCompany,
    formData,
    setFormData,
    loadPlacements,
    handleStudentPhotoUpload,
    handleCompanyLogoUpload,
    handleCreatePlacement,
    handleDeletePlacement,
    handleToggleVisibility
  };
}
