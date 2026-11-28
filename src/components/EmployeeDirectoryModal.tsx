import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  USER_ROLES,
  canManageAllEmployees,
  canManageTraineeAccounts,
  type AuthUser,
  type EmpDirectoryRecord,
  type UserRole,
} from '../types/nemo';
import {
  createEmployeeAccount,
  fetchEmployeeDirectory,
  updateEmployeeAccount,
} from '../services/authService';

interface EmployeeDirectoryModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AuthUser;
}

function getRoleBadgeClass(role: UserRole): string {
  switch (role) {
    case 'Admin':
      return 'bg-[#2b4593] text-white';
    case 'Trainer':
      return 'bg-purple-100 text-purple-800 border border-purple-200';
    case 'Manager':
      return 'bg-amber-100 text-amber-900 border border-amber-200';
    case 'Team Lead':
      return 'bg-indigo-100 text-indigo-800 border border-indigo-200';
    case 'SME':
      return 'bg-cyan-100 text-cyan-800 border border-cyan-200';
    case 'QA':
      return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    case 'Trainee':
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

export const EmployeeDirectoryModal: React.FC<EmployeeDirectoryModalProps> = ({
  open,
  onClose,
  currentUser,
}) => {
  const [users, setUsers] = useState<EmpDirectoryRecord[]>([]);
  const [source, setSource] = useState<'supabase' | 'fallback'>('fallback');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  const [editingUser, setEditingUser] = useState<EmpDirectoryRecord | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const isAdmin = canManageAllEmployees(currentUser.role);
  const canCreateOrEdit = canManageTraineeAccounts(currentUser.role);

  const [formFullName, setFormFullName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('Trainee');
  const [formIsActive, setFormIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadDirectory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEmployeeDirectory();
      setUsers(res.users);
      setSource(res.source);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Employee Directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadDirectory();
    setShowCreateForm(false);
    setEditingUser(null);
    setError(null);
    setSuccess(null);
  }, [open]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  if (!open) return null;

  const openCreate = () => {
    setEditingUser(null);
    setFormFullName('');
    setFormEmail('');
    setFormPassword('');
    setFormRole('Trainee');
    setFormIsActive(true);
    setShowCreateForm(true);
    setError(null);
    setSuccess(null);
  };

  const openEdit = (u: EmpDirectoryRecord) => {
    setShowCreateForm(false);
    setEditingUser(u);
    setFormFullName(u.fullName);
    setFormEmail(u.email);
    setFormPassword('');
    setFormRole(u.role);
    setFormIsActive(u.isActive);
    setError(null);
    setSuccess(null);
  };

  const closeForm = () => {
    setShowCreateForm(false);
    setEditingUser(null);
    setFormPassword('');
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!formFullName.trim()) {
      setError('Full Name is required.');
      return;
    }

    if (showCreateForm) {
      if (!formEmail.trim() || !formEmail.includes('@')) {
        setError('Valid Email ID is required.');
        return;
      }
      if (formPassword.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    } else if (formPassword && formPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      if (showCreateForm) {
        const created = await createEmployeeAccount({
          email: formEmail.trim().toLowerCase(),
          fullName: formFullName.trim(),
          password: formPassword,
          role: isAdmin ? formRole : 'Trainee',
          isActive: formIsActive,
        });
        setUsers((prev) => [created, ...prev]);
        setSuccess(`Created ${created.role} account for ${created.email}.`);
        closeForm();
      } else if (editingUser) {
        const updated = await updateEmployeeAccount(editingUser.id, {
          fullName: formFullName.trim(),
          role: isAdmin ? formRole : 'Trainee',
          isActive: formIsActive,
          password: formPassword ? formPassword : undefined,
        });
        setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSuccess(`Updated account ${updated.email}.`);
        closeForm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user account.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: EmpDirectoryRecord) => {
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateEmployeeAccount(u.id, { isActive: !u.isActive });
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSuccess(
        `${updated.isActive ? 'Activated' : 'Deactivated'} ${updated.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const canModifyRow = (u: EmpDirectoryRecord) => {
    if (isAdmin) return true;
    if (currentUser.role === 'Trainer' && u.role === 'Trainee') return true;
    return false;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-white rounded-[4px] border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#2b4593] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5" />
            <div>
              <h2 className="font-display text-[15px] font-semibold leading-tight">
                Employee Directory (emp_directory)
              </h2>
              <p className="text-[11px] text-blue-100/90">
                {isAdmin
                  ? 'Admin access — create, edit, assign roles, or deactivate accounts'
                  : currentUser.role === 'Trainer'
                    ? 'Trainer access — manage Trainee accounts and review team roster'
                    : `${currentUser.role} access — read-only team directory`}
                {' · '}
                Storage: {source === 'supabase' ? 'Supabase emp_directory' : 'Server Session Store'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/15 cursor-pointer"
            aria-label="Close Employee Directory"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action & Filter Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, or role..."
                className="h-[32px] pl-8 pr-3 w-64 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
              className="h-[32px] px-2.5 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none cursor-pointer"
              aria-label="Filter by Role"
            >
              <option value="ALL">All Roles ({users.length})</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadDirectory}
              disabled={loading}
              className="h-[32px] px-2.5 rounded-[3px] border border-slate-300 bg-white hover:bg-slate-100 text-xs text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {canCreateOrEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="h-[32px] px-3.5 rounded-[3px] bg-[#2b4593] hover:bg-[#223777] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAdmin ? 'Add Employee Account' : 'Add Trainee Account'}</span>
            </button>
          )}
        </div>

        {/* Status Banners */}
        {(error || success) && (
          <div className="px-5 pt-3 shrink-0">
            {error && (
              <div className="px-3 py-2 rounded bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {error}
              </div>
            )}
            {success && (
              <div className="px-3 py-2 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{success}</span>
              </div>
            )}
          </div>
        )}

        {/* Create / Edit Inline Panel */}
        {(showCreateForm || editingUser) && canCreateOrEdit && (
          <form
            onSubmit={handleSaveUser}
            className="mx-5 mt-3 p-4 bg-blue-50/50 border border-blue-200 rounded-[4px] shrink-0"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#2b4593] flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                <span>
                  {showCreateForm
                    ? 'Create New emp_directory Account'
                    : `Edit Account: ${editingUser?.email}`}
                </span>
              </h3>
              <button
                type="button"
                onClick={closeForm}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="e.g. Mayank Semwal"
                  className="w-full h-[32px] px-2.5 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Email ID
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="trainee@flipkart.com"
                  className="w-full h-[32px] px-2.5 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  {editingUser ? 'New Password (optional)' : 'Password (min 6 chars)'}
                </label>
                <input
                  type="password"
                  required={showCreateForm}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder={editingUser ? 'Leave blank to keep current' : '••••••••'}
                  className="w-full h-[32px] px-2.5 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Role
                </label>
                <select
                  value={isAdmin ? formRole : 'Trainee'}
                  disabled={!isAdmin}
                  onChange={(e) => setFormRole(e.target.value as UserRole)}
                  className="w-full h-[32px] px-2.5 text-xs bg-white border border-slate-300 rounded-[3px] focus:border-[#2b4593] focus:outline-none disabled:bg-slate-100 cursor-pointer"
                >
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#2b4593] rounded cursor-pointer"
                />
                <span>Account Active (can log in)</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="h-[32px] px-4 rounded-[3px] bg-[#2b4593] hover:bg-[#223777] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {saving
                  ? 'Saving...'
                  : showCreateForm
                    ? 'Create Account'
                    : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Directory Table */}
        <div className="flex-1 min-h-0 overflow-auto p-5">
          <div className="border border-slate-200 rounded-[3px] overflow-hidden">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Full Name</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200">Email ID</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 w-32">Role</th>
                  <th className="px-3.5 py-2.5 border-r border-slate-200 w-28">Status</th>
                  <th className="px-3.5 py-2.5 w-44 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {loading && users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Loading Employee Directory...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No employee accounts match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const editable = canModifyRow(u);
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 border-r border-slate-200 font-medium text-slate-900">
                          {u.fullName}
                          {isSelf && (
                            <span className="ml-2 text-[10px] font-semibold text-[#2b4593] bg-blue-50 px-1.5 py-0.5 rounded">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200 font-mono-tabular text-slate-700">
                          {u.email}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-[3px] text-[11px] font-semibold ${getRoleBadgeClass(
                              u.role
                            )}`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-slate-200">
                          {u.isActive ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium text-[11.5px]">
                              <UserCheck className="w-3.5 h-3.5" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-medium text-[11.5px]">
                              <UserX className="w-3.5 h-3.5" />
                              Inactive
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {editable ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEdit(u)}
                                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleActive(u)}
                                  className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                                    u.isActive
                                      ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700'
                                      : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {u.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
