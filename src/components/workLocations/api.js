// HTTP for «أماكن العمل». Every call returns the response body.
import api from '../../services/api'

export const listWorkLocations = params =>
  api.get('/admin/work-locations', { params }).then(r => r.data.work_locations)

export const liteWorkLocations = ({ active } = {}) =>
  api.get('/work-locations/lite', { params: active ? { active: 1 } : {} }).then(r => r.data.work_locations)

export const workLocationFilterOptions = () =>
  api.get('/work-locations/filter-options').then(r => r.data)

export const createWorkLocation = body =>
  api.post('/admin/work-locations', body).then(r => r.data)

export const updateWorkLocation = (id, body) =>
  api.patch(`/admin/work-locations/${id}`, body).then(r => r.data)

export const deleteWorkLocation = id =>
  api.delete(`/admin/work-locations/${id}`).then(r => r.data)

export const activateWorkLocation = id =>
  api.post(`/admin/work-locations/${id}/activate`).then(r => r.data)

export const deactivateWorkLocation = (id, reassignToId) =>
  api.post(`/admin/work-locations/${id}/deactivate`, reassignToId ? { reassign_to_id: reassignToId } : {}).then(r => r.data)

export const makeDefaultWorkLocation = id =>
  api.post(`/admin/work-locations/${id}/make-default`).then(r => r.data)

export const workLocationEmployees = (id, params) =>
  api.get(`/admin/work-locations/${id}/employees`, { params }).then(r => r.data.employees)

export const assignmentCandidates = params =>
  api.get('/admin/work-locations/candidates', { params }).then(r => r.data.employees)

export const bulkAssign = body =>
  api.post('/admin/work-locations/bulk-assign', body).then(r => r.data)

export const assignUserWorkLocation = (userId, workLocationId, note) =>
  api.put(`/admin/users/${userId}/work-location`, { work_location_id: workLocationId, ...(note ? { note } : {}) }).then(r => r.data)

export const userWorkLocationHistory = userId =>
  api.get(`/admin/users/${userId}/work-location-history`).then(r => r.data.history)
