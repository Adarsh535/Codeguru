/**
 * ============================================================================
 * CONTROLLER: SYLLABUS & TOPIC COVERAGE (syllabusController.js)
 * ============================================================================
 * GET /api/admin/syllabus   (courses:view)
 * Read-only view for staff: each catalogue course with its syllabus modules
 * (edited in the website course manager, never here) and the batches of that
 * course with the topics their teachers have logged so far.
 * Batches are limited to the caller's branch (teachers: their own batches).
 */

import { Batch, BatchTopic } from '../../models/Academic.js';
import { Course } from '../../models/Course.js';
import { scope, fail } from '../../services/opsHelpers.js';
import { ownBatchFilter } from '../../services/teacherScope.js';

const norm = (s) => String(s || '').trim().toLowerCase();

export const getSyllabusOverview = async (req, res) => {
  try {
    const [courses, batches] = await Promise.all([
      Course.find({}).select('title duration level isActive syllabusModules projectsList').sort({ title: 1 }).lean(),
      Batch.find({ ...scope(req), ...ownBatchFilter(req), status: { $in: ['upcoming', 'running', 'completed'] } })
        .select('code name courseName branchCode teacherName status startDate endDate days startTime endTime students')
        .sort({ status: 1, startDate: -1 })
        .lean()
    ]);

    const ids = batches.map((b) => b._id);
    const [counts, recent] = ids.length
      ? await Promise.all([
        BatchTopic.aggregate([
          { $match: { batchId: { $in: ids } } },
          { $group: { _id: '$batchId', n: { $sum: 1 }, last: { $max: '$date' } } }
        ]),
        BatchTopic.aggregate([
          { $match: { batchId: { $in: ids } } },
          { $sort: { date: -1, createdAt: -1 } },
          { $group: { _id: '$batchId', items: { $push: { date: '$date', title: '$title', by: '$addedByName' } } } },
          { $project: { items: { $slice: ['$items', 6] } } }
        ])
      ])
      : [[], []];
    const countOf = new Map(counts.map((c) => [String(c._id), c]));
    const recentOf = new Map(recent.map((r) => [String(r._id), r.items]));

    const batchView = (b) => ({
      id: b._id,
      code: b.code,
      name: b.name,
      courseName: b.courseName,
      branchCode: b.branchCode,
      teacherName: b.teacherName || '',
      status: b.status,
      startDate: b.startDate,
      endDate: b.endDate,
      timing: `${(b.days || []).join(', ')} · ${b.startTime}–${b.endTime}`,
      students: (b.students || []).length,
      topicsCount: countOf.get(String(b._id))?.n || 0,
      lastTopicDate: countOf.get(String(b._id))?.last || null,
      recentTopics: recentOf.get(String(b._id)) || []
    });

    const byCourse = new Map();
    const loose = [];
    const titles = new Map(courses.map((c) => [norm(c.title), String(c._id)]));
    for (const b of batches) {
      const cid = titles.get(norm(b.courseName));
      if (cid) {
        if (!byCourse.has(cid)) byCourse.set(cid, []);
        byCourse.get(cid).push(batchView(b));
      } else loose.push(batchView(b));
    }

    return res.json({
      success: true,
      data: {
        courses: courses.map((c) => ({
          id: c._id,
          title: c.title,
          duration: c.duration || '',
          level: c.level || '',
          isActive: c.isActive !== false,
          modules: (c.syllabusModules || []).map((m) => ({ title: m.title || '', desc: m.desc || '' })),
          projects: (c.projectsList || []).map((p) => ({ name: p.name || '', tech: p.tech || '' })),
          batches: byCourse.get(String(c._id)) || []
        })),
        // batches whose course name does not match any catalogue course
        otherBatches: loose
      }
    });
  } catch (error) {
    console.error('[getSyllabusOverview Error]:', error.message);
    return fail(res, 500, 'Could not load the syllabus overview');
  }
};
