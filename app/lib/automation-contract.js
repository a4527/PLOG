import { z } from 'zod';

const text = z.string().trim().min(1).max(240);
const textList = z.array(text).max(40).nullish();
export const runIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/);
const jobId = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n);
const dateTime = z.iso.datetime({ offset: true });
const status = z.enum(['open', 'closed', 'unknown']);

const source = z.object({
  platform: text,
  externalId: text.nullish(),
  url: z.url({ protocol: /^https?$/ }).max(2048).refine(value => {
    const url = URL.parse(value);
    return Boolean(url?.hostname && !url.username && !url.password);
  }),
  verifiedAt: dateTime.nullish(),
}).strict();

export const jobBatchSchema = z.object({
  schemaVersion: z.literal('1.0'),
  runId: runIdSchema,
  jobs: z.array(z.unknown()).min(1).max(50),
}).strict();

export const jobSchema = z.object({
  jobId: jobId.optional(),
  companyName: text.nullish(),
  title: text.nullish(),
  roleName: text.nullish(),
  roleCategory: text.nullish(),
  recruitmentRound: text.nullish(),
  location: text.nullish(),
  employmentType: text.nullish(),
  experienceCondition: text.nullish(),
  experienceType: z.enum(['entry', 'mixed', 'experienced', 'unrestricted']).nullish(),
  entryEligible: z.boolean().nullish(),
  startsOn: z.iso.date().nullish(),
  deadline: z.union([z.iso.date(), dateTime]).nullish(),
  recruitmentStatus: status.nullish(),
  verificationStatus: z.enum(['verified', 'unknown']).nullish(),
  sources: z.array(source).max(10).nullish(),
  responsibilities: textList,
  competencies: z.object({required:textList, preferred:textList, mentioned:textList}).strict().nullish(),
  technologies: textList,
  talentKeywords: textList,
}).strict();

export const jobQueueSchema = z.object({
  status: status.optional(),
  verifiedBefore: dateTime.optional(),
  after: jobId.optional(),
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).optional(),
}).strict();
