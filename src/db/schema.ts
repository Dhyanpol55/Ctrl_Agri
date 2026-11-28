import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default(''),
  role: text('role').notNull().default('farmer'), // 'farmer' | 'agronomist' | 'admin'
  preferredLanguage: text('preferred_language').notNull().default('en'), // 'en' | 'kn'
  lowDataMode: boolean('low_data_mode').notNull().default(false),
  communityConsent: boolean('community_consent').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const farms = pgTable('farms', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  village: text('village').notNull(),
  taluk: text('taluk').notNull(),
  district: text('district').notNull().default('Belagavi'),
  state: text('state').notNull().default('Karnataka'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  isPilotFarm: boolean('is_pilot_farm').notNull().default(false),
  pilotConsent: boolean('pilot_consent').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const plots = pgTable('plots', {
  id: serial('id').primaryKey(),
  farmId: integer('farm_id').references(() => farms.id).notNull(),
  userId: integer('user_id').references(() => users.id).notNull(),
  name: text('name').notNull(),
  crop: text('crop').notNull(),
  variety: text('variety').default(''),
  supportLevel: text('support_level').notNull().default('unsupported'), // 'supported' | 'experimental' | 'unsupported'
  plantingDate: text('planting_date').default(''),
  floweringStartDate: text('flowering_start_date').default(''),
  growthStage: text('growth_stage').notNull().default('flowering'),
  areaAcres: doublePrecision('area_acres'),
  irrigationMethod: text('irrigation_method').default('drip'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const plants = pgTable('plants', {
  id: serial('id').primaryKey(),
  plotId: integer('plot_id').references(() => plots.id).notNull(),
  userId: integer('user_id').references(() => users.id).notNull(),
  plantCode: text('plant_code').notNull(),
  clusterCode: text('cluster_code').notNull(),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const observations = pgTable('observations', {
  id: serial('id').primaryKey(),
  clientUuid: text('client_uuid').notNull().unique(),
  userId: integer('user_id').references(() => users.id).notNull(),
  plotId: integer('plot_id').references(() => plots.id),
  plantId: integer('plant_id').references(() => plants.id),
  crop: text('crop').notNull(),
  supportLevel: text('support_level').notNull().default('unsupported'),
  growthStage: text('growth_stage').notNull().default('flowering'),
  plantPart: text('plant_part').notNull().default('open_blossom'),
  visualCondition: text('visual_condition').notNull().default('uncertain'),
  confidence: doublePrecision('confidence').notNull().default(0),
  uncertaintyReason: text('uncertainty_reason').default(''),
  imageQualityScore: doublePrecision('image_quality_score').notNull().default(0),
  imageQualityIssues: jsonb('image_quality_issues').$type<string[]>().default([]),
  boundingRegion: jsonb('bounding_region').$type<{ ymin: number; xmin: number; ymax: number; xmax: number; label: string } | null>(),
  imageDataUrl: text('image_data_url').default(''),
  extraImageUrls: jsonb('extra_image_urls').$type<Array<{ role: string; dataUrl: string; capturedAt: string }>>().default([]),
  notes: text('notes').default(''),
  environmentalContext: jsonb('environmental_context').$type<Record<string, unknown> | null>(),
  fusionBreakdown: jsonb('fusion_breakdown').$type<Record<string, unknown> | null>(),
  safeNextSteps: jsonb('safe_next_steps').$type<Record<string, unknown> | null>(),
  modelVersion: text('model_version').notNull().default('unavailable'),
  syncStatus: text('sync_status').notNull().default('completed'),
  expertStatus: text('expert_status').notNull().default('none'),
  consentForCommunity: boolean('consent_for_community').notNull().default(false),
  lightingCondition: text('lighting_condition').default('natural_daylight'),
  cameraType: text('camera_type').default('mobile_web'),
  capturedAt: timestamp('captured_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const investigations = pgTable('investigations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  plotId: integer('plot_id').references(() => plots.id),
  observationId: integer('observation_id').references(() => observations.id),
  crop: text('crop').notNull(),
  growthStage: text('growth_stage').notNull(),
  symptoms: jsonb('symptoms').$type<string[]>().notNull(),
  scope: text('scope').notNull(),
  onsetTime: text('onset_time').notNull(),
  weatherEvents: text('weather_events').notNull(),
  irrigationRegular: text('irrigation_regular').notNull(),
  insectsVisible: text('insects_visible').notNull(),
  nearbySimilar: text('nearby_similar').notNull(),
  possibleFactors: jsonb('possible_factors').$type<Array<{ factor: string; likelihood: string; rationale: string }>>().notNull(),
  supportingObservations: jsonb('supporting_observations').$type<string[]>().notNull(),
  missingInfo: jsonb('missing_info').$type<string[]>().notNull(),
  recommendedInspection: text('recommended_inspection').notNull(),
  expertAdvisable: boolean('expert_advisable').notNull().default(true),
  modelVersion: text('model_version').notNull().default('gemini-4-hydrogen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const followUps = pgTable('follow_ups', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  observationId: integer('observation_id').references(() => observations.id),
  plotId: integer('plot_id').references(() => plots.id),
  title: text('title').notNull(),
  dueDate: text('due_date').notNull(),
  reminderType: text('reminder_type').notNull().default('reinspect_cluster'),
  actionTaken: text('action_taken').default(''),
  outcome: text('outcome').notNull().default('unknown'), // 'improved' | 'unchanged' | 'worsened' | 'flower_dropped' | 'recovered' | 'unknown'
  expertContacted: boolean('expert_contacted').notNull().default(false),
  notes: text('notes').default(''),
  googleTaskId: text('google_task_id').default(''),
  googleCalendarEventId: text('google_calendar_event_id').default(''),
  completed: boolean('completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const scoutingSessions = pgTable('scouting_sessions', {
  id: serial('id').primaryKey(),
  clientUuid: text('client_uuid').notNull().unique(),
  userId: integer('user_id').references(() => users.id).notNull(),
  plotId: integer('plot_id').references(() => plots.id),
  crop: text('crop').notNull(),
  protocolName: text('protocol_name').notNull().default('5-Plant Pilot Protocol'),
  plantsInspected: integer('plants_inspected').notNull(),
  clustersInspected: integer('clusters_inspected').notNull(),
  healthyCount: integer('healthy_count').notNull().default(0),
  suspiciousCount: integer('suspicious_count').notNull().default(0),
  affectedProportion: doublePrecision('affected_proportion').notNull().default(0),
  symptomsSummary: jsonb('symptoms_summary').$type<string[]>().default([]),
  plantRecords: jsonb('plant_records').$type<Array<{ plantCode: string; clustersChecked: number; suspiciousClusters: number; symptoms: string[]; notes: string }>>().default([]),
  nextInspectionDate: text('next_inspection_date').default(''),
  syncStatus: text('sync_status').notNull().default('completed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expertCases = pgTable('expert_cases', {
  id: serial('id').primaryKey(),
  observationId: integer('observation_id').references(() => observations.id),
  farmerUserId: integer('farmer_user_id').references(() => users.id).notNull(),
  plotId: integer('plot_id').references(() => plots.id),
  crop: text('crop').notNull(),
  variety: text('variety').default(''),
  growthStage: text('growth_stage').notNull(),
  region: text('region').default('Belagavi'),
  visibleSymptoms: text('visible_symptoms').notNull(),
  environmentalInfo: jsonb('environmental_info').$type<Record<string, unknown> | null>(),
  aiSummary: jsonb('ai_summary').$type<Record<string, unknown> | null>(),
  imageDataUrl: text('image_data_url').default(''),
  status: text('status').notNull().default('awaiting_review'), // 'awaiting_review' | 'under_review' | 'more_info_required' | 'expert_reviewed' | 'lab_confirmed' | 'inconclusive'
  urgency: text('urgency').notNull().default('medium'), // 'low' | 'medium' | 'high'
  assignedExpertUid: text('assigned_expert_uid').default(''),
  expertReviewerEmail: text('expert_reviewer_email').default(''),
  expertLabel: text('expert_label').default(''),
  expertComments: text('expert_comments').default(''),
  annotatedRegion: jsonb('annotated_region').$type<{ ymin: number; xmin: number; ymax: number; xmax: number; note: string } | null>(),
  labConfirmed: boolean('lab_confirmed').notNull().default(false),
  farmerFeedbackHelpful: boolean('farmer_feedback_helpful'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activeLearningQueue = pgTable('active_learning_queue', {
  id: serial('id').primaryKey(),
  observationId: integer('observation_id').references(() => observations.id).notNull(),
  priorityReason: text('priority_reason').notNull(),
  priorityScore: doublePrecision('priority_score').notNull().default(0.5),
  crop: text('crop').notNull(),
  lightingCondition: text('lighting_condition').default('natural_daylight'),
  status: text('status').notNull().default('pending_expert_label'), // 'pending_expert_label' | 'verified' | 'rejected'
  reviewedByUid: text('reviewed_by_uid').default(''),
  verifiedLabel: text('verified_label').default(''),
  annotationNotes: text('annotation_notes').default(''),
  annotationHistory: jsonb('annotation_history').$type<Array<{ actorUid: string; label: string; note: string; at: string }>>().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const modelRegistry = pgTable('model_registry', {
  id: serial('id').primaryKey(),
  version: text('version').notNull().unique(),
  datasetVersion: text('dataset_version').notNull(),
  trainingConfig: jsonb('training_config').$type<Record<string, unknown>>().notNull(),
  evaluationReport: jsonb('evaluation_report').$type<Record<string, unknown>>().notNull(),
  calibrationInfo: text('calibration_info').notNull(),
  isActive: boolean('is_active').notNull().default(false),
  isAvailable: boolean('is_available').notNull().default(true),
  deployedAt: timestamp('deployed_at').defaultNow().notNull(),
});

export const sensorReadings = pgTable('sensor_readings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  plotId: integer('plot_id').references(() => plots.id),
  sourceType: text('source_type').notNull().default('manual'), // 'manual' | 'estimated' | 'iot_esp32'
  deviceId: text('device_id').default(''),
  temperatureC: doublePrecision('temperature_c'),
  relativeHumidity: doublePrecision('relative_humidity'),
  rainfallMm: doublePrecision('rainfall_mm'),
  leafWetnessEstimated: boolean('leaf_wetness_estimated').notNull().default(true),
  leafWetnessHours: doublePrecision('leaf_wetness_hours'),
  soilMoisturePct: doublePrecision('soil_moisture_pct'),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const knowledgeArticles = pgTable('knowledge_articles', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  crop: text('crop').notNull(),
  topic: text('topic').notNull(),
  description: text('description').notNull(),
  sourceUrl: text('source_url').notNull(),
  institution: text('institution').notNull(),
  publicationDate: text('publication_date').notNull(),
  lastVerifiedDate: text('last_verified_date').notNull(),
  regionApplicability: text('region_applicability').notNull(),
  language: text('language').notNull().default('en'),
  reviewStatus: text('review_status').notNull().default('reviewed'), // 'reviewed' | 'unreviewed_draft'
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pilotMetrics = pgTable('pilot_metrics', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  farmId: integer('farm_id').references(() => farms.id),
  captureDurationSec: integer('capture_duration_sec').notNull(),
  imageRejected: boolean('image_rejected').notNull().default(false),
  usefulResult: boolean('useful_result').notNull().default(true),
  farmerUnderstandingRating: integer('farmer_understanding_rating'),
  recommendationUsefulnessRating: integer('recommendation_usefulness_rating'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  farms: many(farms),
  observations: many(observations),
}));

export const farmsRelations = relations(farms, ({ one, many }) => ({
  owner: one(users, { fields: [farms.userId], references: [users.id] }),
  plots: many(plots),
}));

export const plotsRelations = relations(plots, ({ one, many }) => ({
  farm: one(farms, { fields: [plots.farmId], references: [farms.id] }),
  plants: many(plants),
  observations: many(observations),
}));
