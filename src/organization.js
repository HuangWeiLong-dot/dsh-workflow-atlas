/**
 * Workflow Atlas-owned organization registry: Employees and Companies.
 *
 * Fully self-contained. No external plugin is read or required.
 * Built-in entries are generic templates; user entries are persisted below the
 * plugin's own dataDir in organization.json.
 */
import { existsSync, readFileSync } from 'node:fs';
import { BUILTIN_ROLES } from './roles.js';
import { saveAtomic } from './atlas.js';

export const DEFAULT_COMPANY = 'general-delivery';
export const SEAT_KEYS = Object.freeze(['planner', 'lead', 'reviewer', 'frontend', 'backend', 'module']);
const SLUG = /^[a-z0-9][a-z0-9-]{1,63}$/;
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/;
const MAX_TEXT = 64 * 1024;

const text = (value, key, max, required = true) => {
  if (value === undefined || value === null || value === '') {
    if (!required) return '';
    throw new Error(`${key} is required`);
  }
  if (typeof value !== 'string') throw new Error(`${key} must be a string`);
  const trimmed = value.trim();
  if (!trimmed && required) throw new Error(`${key} is required`);
  if (trimmed.length > max) throw new Error(`${key} exceeds ${max} characters`);
  return trimmed;
};
const slug = (value, key) => {
  const id = text(value, key, 64);
  if (!SLUG.test(id)) throw new Error(`${key} must use 2-64 lowercase letters, digits or hyphens`);
  return id;
};
const skills = value => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) throw new Error('skills must be an array of at most 32 names');
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string' || !SKILL_NAME.test(item.trim())) throw new Error(`Invalid skill name: ${String(item)}`);
    if (!out.includes(item.trim())) out.push(item.trim());
  }
  return out;
};
const route = value => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('employee.route must be { provider, model, effort? }');
  const provider = typeof value.provider === 'string' ? value.provider.trim() : '';
  const model = typeof value.model === 'string' ? value.model.trim() : '';
  const effort = typeof value.effort === 'string' ? value.effort.trim() : '';
  if (!provider && !model) return undefined;
  if (!provider || !model) throw new Error('employee.route requires both provider and model, or omit both to inherit');
  if (provider.length > 120 || model.length > 160 || effort.length > 80) throw new Error('employee.route value is too long');
  return { provider, model, ...(effort ? { effort } : {}) };
};
const budget = value => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('company.budget must be { maxAgents?, maxWorkers? }');
  const out = {};
  for (const key of ['maxAgents', 'maxWorkers']) {
    if (value[key] === undefined || value[key] === '' || value[key] === null) continue;
    const n = Number(value[key]);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new Error(`company.budget.${key} must be an integer from 1 to 100`);
    out[key] = n;
  }
  return Object.keys(out).length ? out : undefined;
};
const makeEmployee = input => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('employee object is required');
  const id = slug(input.id, 'employee.id');
  if (Object.hasOwn(BUILTIN_ROLES, id)) throw new Error(`Built-in employee "${id}" is read-only; use a new custom id`);
  const employeeRoute = route(input.route);
  // Recommended skills are advisory metadata only. They never bind or load a skill.
  if (input.recommendedSkills !== undefined && (!Array.isArray(input.recommendedSkills) || input.recommendedSkills.length > 32)) {
    throw new Error('employee.recommendedSkills must be an array of at most 32 names');
  }
  const recommended = input.recommendedSkills === undefined ? undefined : skills(input.recommendedSkills);
  return {
    id, name: text(input.name, 'employee.name', 120),
    description: text(input.description, 'employee.description', 1000, false),
    instructions: text(input.instructions, 'employee.instructions', MAX_TEXT),
    skills: skills(input.skills), ...(employeeRoute ? { route: employeeRoute } : {}), source: 'custom',
    ...(input.recommendedSkills !== undefined ? { recommendedSkills: recommended } : {}),
  };
};
const makeCompany = (input, all) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('company object is required');
  const id = slug(input.id, 'company.id');
  if (Object.hasOwn(BUILTIN_COMPANIES, id)) throw new Error(`Built-in company "${id}" is read-only; duplicate it with a new id`);
  const leader = slug(input.leader, 'company.leader');
  if (!all[leader]) throw new Error(`Unknown leader employee: ${leader}`);
  if (!Array.isArray(input.employees) || !input.employees.length) throw new Error('company.employees must list at least one employee');
  const roster = [...new Set(input.employees.map(value => slug(value, 'company.employees')))];
  if (roster.some(value => !all[value])) throw new Error('company.employees contains an unknown employee');
  if (!roster.includes(leader)) roster.push(leader);
  const rawSeats = input.seats && typeof input.seats === 'object' ? input.seats : {};
  const seats = {};
  for (const key of SEAT_KEYS) {
    if (rawSeats[key] === undefined || rawSeats[key] === '') continue;
    const who = slug(rawSeats[key], `company.seats.${key}`);
    if (!all[who]) throw new Error(`Unknown employee in seats.${key}: ${who}`);
    if (!roster.includes(who)) throw new Error(`seats.${key} employee "${who}" must belong to company.employees`);
    seats[key] = who;
  }
  const companyBudget = budget(input.budget);
  return {
    id, name: text(input.name, 'company.name', 120),
    description: text(input.description, 'company.description', 1000, false),
    leader, employees: roster, seats, ...(companyBudget ? { budget: companyBudget } : {}), source: 'custom',
  };
};
const employeeOut = next => ({ ...next, skills: [...next.skills], ...(next.recommendedSkills ? { recommendedSkills: [...next.recommendedSkills] } : {}), ...(next.route ? { route: { ...next.route } } : {}) });
const companyOut = next => ({ ...next, employees: [...next.employees], seats: { ...next.seats }, ...(next.budget ? { budget: { ...next.budget } } : {}) });

const builtin = () => Object.fromEntries(Object.entries(BUILTIN_ROLES).map(([id, role]) => [id, {
  id, name: role.name, description: role.description, instructions: role.instructions, skills: [], source: 'builtin',
  recommendedSkills: [...role.recommendedSkills],
}]));

export const BUILTIN_COMPANIES = Object.freeze({
  'general-delivery': Object.freeze({
    id: 'general-delivery', name: 'General Delivery Team', source: 'builtin',
    description: 'General software delivery: planning, implementation, independent review, design and verification roles.',
    leader: 'tech-lead',
    employees: ['tech-lead', 'planner', 'frontend-developer', 'backend-architect', 'software-engineer', 'ui-designer', 'code-reviewer', 'test-automation-engineer', 'devops-automator'],
    seats: { planner: 'planner', lead: 'planner', reviewer: 'code-reviewer', frontend: 'frontend-developer', backend: 'backend-architect', module: 'software-engineer' },
    budget: { maxAgents: 16, maxWorkers: 6 },
  }),
  'lean-pair': Object.freeze({
    id: 'lean-pair', name: 'Lean Delivery Pair', source: 'builtin',
    description: 'Small delivery team for contained work: one broad engineer, a lead and an independent reviewer.',
    leader: 'tech-lead',
    employees: ['tech-lead', 'software-engineer', 'planner', 'code-reviewer'],
    seats: { planner: 'software-engineer', lead: 'software-engineer', reviewer: 'code-reviewer', frontend: 'software-engineer', backend: 'software-engineer', module: 'software-engineer' },
    budget: { maxAgents: 8, maxWorkers: 2 },
  }),
  'full-product-org': Object.freeze({
    id: 'full-product-org', name: 'Full Product Org', source: 'builtin',
    description: 'Cross-functional product organization covering discovery, design, engineering, quality, launch and customer feedback.',
    leader: 'tech-lead',
    employees: ['tech-lead', 'product-manager', 'project-manager', 'ux-researcher', 'ui-designer', 'brand-designer', 'planner', 'software-engineer', 'frontend-developer', 'backend-architect', 'mobile-developer', 'devops-automator', 'test-automation-engineer', 'qa-lead', 'code-reviewer', 'technical-writer', 'growth-marketer', 'content-strategist', 'support-lead', 'analytics-engineer', 'security-engineer'],
    seats: { planner: 'planner', lead: 'tech-lead', reviewer: 'code-reviewer', frontend: 'frontend-developer', backend: 'backend-architect', module: 'software-engineer' },
    budget: { maxAgents: 24, maxWorkers: 8 },
  }),
  'ai-platform-team': Object.freeze({
    id: 'ai-platform-team', name: 'AI Platform Team', source: 'builtin',
    description: 'Builds and operates AI and data platforms: model pipelines, evaluation, backend services, security and reliable infrastructure.',
    leader: 'solutions-architect',
    employees: ['solutions-architect', 'ml-engineer', 'data-engineer', 'analytics-engineer', 'platform-engineer', 'backend-architect', 'software-engineer', 'frontend-developer', 'devops-automator', 'security-engineer', 'test-automation-engineer', 'qa-lead', 'code-reviewer', 'technical-writer'],
    seats: { planner: 'solutions-architect', lead: 'solutions-architect', reviewer: 'code-reviewer', frontend: 'frontend-developer', backend: 'backend-architect', module: 'software-engineer' },
    budget: { maxAgents: 20, maxWorkers: 8 },
  }),
  'growth-marketing-team': Object.freeze({
    id: 'growth-marketing-team', name: 'Growth Marketing Team', source: 'builtin',
    description: 'Plans and runs measurable growth campaigns: audience research, content, acquisition experiments and performance reporting.',
    leader: 'growth-marketer',
    employees: ['growth-marketer', 'content-strategist', 'brand-designer', 'ui-designer', 'ux-researcher', 'research-synthesist', 'product-manager', 'project-manager', 'analytics-engineer', 'data-engineer', 'support-lead', 'technical-writer', 'localization-specialist'],
    seats: { planner: 'growth-marketer', lead: 'growth-marketer', reviewer: 'ux-researcher', frontend: 'ui-designer', backend: 'analytics-engineer', module: 'content-strategist' },
    budget: { maxAgents: 14, maxWorkers: 6 },
  }),
  'enterprise-delivery': Object.freeze({
    id: 'enterprise-delivery', name: 'Enterprise Delivery Team', source: 'builtin',
    description: 'Delivers multi-stakeholder engagements with architecture, security, legal, finance and operations oversight alongside engineering.',
    leader: 'project-manager',
    employees: ['project-manager', 'chief-of-staff', 'solutions-architect', 'product-manager', 'technical-writer', 'security-engineer', 'backend-architect', 'frontend-developer', 'software-engineer', 'platform-engineer', 'devops-automator', 'data-engineer', 'qa-lead', 'test-automation-engineer', 'code-reviewer', 'finance-analyst', 'legal-counsel', 'operations-manager', 'sales-strategist', 'support-lead', 'recruiter', 'planner', 'tech-lead'],
    seats: { planner: 'solutions-architect', lead: 'tech-lead', reviewer: 'code-reviewer', frontend: 'frontend-developer', backend: 'backend-architect', module: 'software-engineer' },
    budget: { maxAgents: 18, maxWorkers: 6 },
  }),
});

export function createOrganization(file) {
  const empty = () => ({ version: 1, employees: {}, companies: {}, routes: {} });
  let stored = empty();
  if (existsSync(file)) {
    try {
      const read = JSON.parse(readFileSync(file, 'utf8'));
      if (read?.version === 1 && typeof read.employees === 'object' && typeof read.companies === 'object') {
        const routes = {};
        if (read.routes && typeof read.routes === 'object' && !Array.isArray(read.routes)) {
          for (const [id, value] of Object.entries(read.routes)) {
            if (!Object.hasOwn(BUILTIN_ROLES, id)) continue;
            try { const next = route(value); if (next) routes[id] = next; } catch { /* ignore invalid override */ }
          }
        }
        stored = { ...read, routes };
      }
    } catch { /* corrupt user data is left inspectable at the path; built-ins still work */ }
  }
  const persist = () => saveAtomic(file, JSON.stringify(stored, null, 2) + '\n');
  const employees = () => {
    const all = { ...builtin(), ...stored.employees };
    for (const [id, override] of Object.entries(stored.routes ?? {})) {
      if (Object.hasOwn(BUILTIN_ROLES, id) && all[id]) all[id] = { ...all[id], route: { ...override } };
    }
    return all;
  };
  const companies = () => ({ ...BUILTIN_COMPANIES, ...stored.companies });
  const employee = id => employees()[id];
  const getCompany = id => companies()[id];

  return {
    file,
    listEmployees: () => Object.values(employees()).map(e => ({ ...e, skills: [...(e.skills ?? [])], ...(e.recommendedSkills ? { recommendedSkills: [...e.recommendedSkills] } : {}), ...(e.route ? { route: { ...e.route } } : {}) })),
    listCompanies: () => Object.values(companies()).map(c => ({ ...c, employees: [...c.employees], seats: { ...c.seats }, ...(c.budget ? { budget: { ...c.budget } } : {}) })),
    getEmployee: employee,
    getCompany,
    saveEmployee(input) {
      // A route-only patch lets the UI change any position's default model
      // without making built-in instructions, skills or identity editable.
      if (input && typeof input === 'object' && !Array.isArray(input) && Object.hasOwn(input, 'id')
        && Object.keys(input).every(key => key === 'id' || key === 'route')) {
        const id = slug(input.id, 'employee.id');
        const normalized = route(input.route);
        if (Object.hasOwn(BUILTIN_ROLES, id)) {
          if (normalized) stored.routes[id] = normalized; else delete stored.routes[id];
        } else if (stored.employees[id]) {
          if (normalized) stored.employees[id].route = normalized; else delete stored.employees[id].route;
        } else {
          throw new Error(`Unknown employee: ${id}`);
        }
        persist(); return employeeOut(employee(id));
      }
      const next = makeEmployee(input);
      stored.employees[next.id] = next; persist(); return employeeOut(next);
    },
    saveCompany(input) {
      const next = makeCompany(input, employees());
      stored.companies[next.id] = next; persist(); return companyOut(next);
    },
    exportData() {
      return {
        format: 'workflow-atlas-organization', version: 1, exportedAt: new Date().toISOString(),
        employees: Object.values(stored.employees).map(employeeOut),
        companies: Object.values(stored.companies).map(companyOut),
        routes: Object.fromEntries(Object.entries(stored.routes ?? {}).map(([id, value]) => [id, { ...value }])),
      };
    },
    importData(payload, { mode = 'merge' } = {}) {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Organization import must be a JSON object');
      if (payload.format !== 'workflow-atlas-organization' || payload.version !== 1) throw new Error('Unsupported organization export format; expected workflow-atlas-organization version 1');
      if (!['merge', 'replace'].includes(mode)) throw new Error('Import mode must be "merge" or "replace"');
      if (!Array.isArray(payload.employees) || !Array.isArray(payload.companies)) throw new Error('Import must contain employees[] and companies[] arrays');
      if (payload.employees.length > 200 || payload.companies.length > 100) throw new Error('Import exceeds allowed organization size');
      const candidateEmployees = mode === 'replace' ? {} : { ...stored.employees };
      const candidateCompanies = mode === 'replace' ? {} : { ...stored.companies };
      for (const input of payload.employees) {
        const next = makeEmployee(input);
        if (Object.hasOwn(candidateEmployees, next.id)) throw new Error(`Employee id conflict during ${mode}: "${next.id}"`);
        candidateEmployees[next.id] = next;
      }
      const allEmployees = { ...builtin(), ...candidateEmployees };
      for (const input of payload.companies) {
        const next = makeCompany(input, allEmployees);
        if (Object.hasOwn(candidateCompanies, next.id)) throw new Error(`Company id conflict during ${mode}: "${next.id}"`);
        candidateCompanies[next.id] = next;
      }
      const candidateRoutes = mode === 'replace' ? {} : { ...(stored.routes ?? {}) };
      if (payload.routes !== undefined) {
        if (!payload.routes || typeof payload.routes !== 'object' || Array.isArray(payload.routes)) throw new Error('Import routes must be an object of built-in employee model overrides');
        for (const [id, value] of Object.entries(payload.routes)) {
          if (!Object.hasOwn(BUILTIN_ROLES, id)) throw new Error(`Unknown built-in employee override: ${id}`);
          const normalized = route(value);
          if (normalized) candidateRoutes[id] = normalized; else delete candidateRoutes[id];
        }
      }
      // Every entity validated first; commit memory and disk only after the whole import passes.
      stored = { version: 1, employees: candidateEmployees, companies: candidateCompanies, routes: candidateRoutes };
      persist();
      return { mode, employees: Object.keys(candidateEmployees).length, companies: Object.keys(candidateCompanies).length };
    },
    hasBackup() {
      return existsSync(`${file}.last`);
    },
    removeEmployee(id) {
      if (Object.hasOwn(BUILTIN_ROLES, id)) throw new Error('Built-in employees cannot be deleted');
      if (!stored.employees[id]) throw new Error(`Unknown custom employee: ${id}`);
      if (Object.values(companies()).some(company => company.employees.includes(id))) throw new Error(`Employee "${id}" is used by a company; remove it from the company first`);
      delete stored.employees[id]; persist(); return { id };
    },
    removeCompany(id) {
      if (Object.hasOwn(BUILTIN_COMPANIES, id)) throw new Error('Built-in companies cannot be deleted');
      if (!stored.companies[id]) throw new Error(`Unknown custom company: ${id}`);
      delete stored.companies[id]; persist(); return { id };
    },
    assignDefaults(companyId, lanes, resolveSkills = employee => [...(employee.skills ?? [])]) {
      const company = companyId ? getCompany(companyId) : null;
      if (companyId && !company) throw new Error(`Unknown company: ${companyId}`);
      const all = employees();
      const ids = Object.keys(all);
      const preferred = ['planner', 'tech-lead', 'software-engineer', 'frontend-developer', 'backend-architect', 'ui-designer', 'test-automation-engineer', 'devops-automator', 'code-reviewer'];
      const fallbackPlanner = ids.includes('planner') ? 'planner' : ids.includes('tech-lead') ? 'tech-lead' : ids[0];
      const assignments = {};
      for (const lane of lanes) {
        let plannerId, workerId, reviewerId;
        if (company) {
          const fallbackWorker = company.seats[lane.role] ?? company.seats.lead ?? company.seats.module ?? company.seats.planner ?? company.leader;
          plannerId = company.seats.planner ?? company.leader;
          workerId = fallbackWorker;
          reviewerId = company.seats.reviewer ?? company.leader;
        } else {
          plannerId = fallbackPlanner;
          workerId = lane.role === 'frontend' && all['frontend-developer'] ? 'frontend-developer'
            : lane.role === 'backend' && all['backend-architect'] ? 'backend-architect'
              : lane.role === 'lead' && all['tech-lead'] ? 'tech-lead'
                : all['software-engineer'] ? 'software-engineer'
                  : ids.find(id => id !== plannerId) ?? plannerId;
          reviewerId = all['code-reviewer'] ? 'code-reviewer' : ids.find(id => id !== plannerId && id !== workerId) ?? plannerId;
        }
        const planner = employee(plannerId), worker = employee(workerId);
        let reviewer = employee(reviewerId);
        if (!planner || !worker || !reviewer) throw new Error(`${company ? `Company "${companyId}" seats` : 'Default staffing'} reference missing employees`);
        if (reviewerId === plannerId || reviewerId === workerId) {
          const candidates = company ? company.employees : [...preferred.filter(id => all[id]), ...ids.filter(id => !preferred.includes(id))];
          const alternative = candidates.find(id => id !== plannerId && id !== workerId && all[id]);
          if (!alternative) throw new Error(`Cannot choose an independent reviewer for lane "${lane.id}"; add another employee to the company or choose a wider team preset`);
          reviewerId = alternative;
          reviewer = all[alternative];
        }
        assignments[lane.id] = {
          plannerEmployeeId: plannerId, plannerSkills: [...(resolveSkills(planner) ?? [])],
          workerEmployeeId: workerId, workerSkills: [...(resolveSkills(worker) ?? [])],
          reviewerEmployeeId: reviewerId, reviewerSkills: [...(resolveSkills(reviewer) ?? [])],
        };
      }
      return assignments;
    },
  };
}
