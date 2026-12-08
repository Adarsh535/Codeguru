/**
 * ============================================================================
 * CONTROLLER: ADMIN MANAGEMENT & AUDIT LOGS (adminController.js)
 * ============================================================================
 * Protected administration controller for:
 * - Admin overview & statistics
 * (Staff, roles, branches and audit logs live in accessController.js)
 */

import { Admin } from '../../models/Admin.js';
import { Student } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { Course } from '../../models/Course.js';
import { Enrollment } from '../../models/Enrollment.js';
import { Batch } from '../../models/Academic.js';
import { isTeacherScoped, teacherStudentIds } from '../../services/teacherScope.js';

/**
 * @route   GET /admin/dashboard or /api/admin/dashboard
 * @desc    Get dashboard metrics & telemetry overview
 * @access  Admin Private (requires requireAdmin)
 */
export const getAdminDashboardStats = async (req, res) => {
  try {
    // Teachers see only their own numbers, never institute totals
    if (isTeacherScoped(req)) {
      const [students, myBatches] = await Promise.all([
        teacherStudentIds(req),
        Batch.countDocuments({ teacherId: req.admin._id, status: { $in: ['upcoming', 'running'] } })
      ]);
      return res.status(200).json({
        success: true,
        data: { totalStudents: students.length, myBatches, limited: true, serverTime: new Date().toISOString() }
      });
    }
    const [totalStudents, totalAdmins, totalLeads, totalCourses, totalEnrollments] = await Promise.all([
      Student.countDocuments().catch(() => 0),
      Admin.countDocuments().catch(() => 0),
      Lead.countDocuments().catch(() => 0),
      Course.countDocuments().catch(() => 0),
      Enrollment.countDocuments().catch(() => 0)
    ]);

    return res.status(200).json({
      success: true,
      data: {
        totalStudents,
        totalAdmins,
        totalLeads,
        totalCourses,
        totalEnrollments,
        serverTime: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('[adminController getAdminDashboardStats Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to fetch dashboard metrics' });
  }
};
