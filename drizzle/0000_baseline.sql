CREATE TYPE "public"."access_request_status" AS ENUM('PENDING', 'APPROVED', 'DENIED');--> statement-breakpoint
CREATE TYPE "public"."account_kind" AS ENUM('APP', 'ROLE');--> statement-breakpoint
CREATE TYPE "public"."applies_to" AS ENUM('PARTY', 'DARTY', 'BOTH');--> statement-breakpoint
CREATE TYPE "public"."approval_method" AS ENUM('AUTO', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."change_action" AS ENUM('AMEND', 'REMOVE', 'RENAME');--> statement-breakpoint
CREATE TYPE "public"."equipment_change_kind" AS ENUM('ADDED', 'USED', 'BROKEN', 'LOST', 'RECOUNTED', 'EDITED', 'RETIRED', 'RESTORED');--> statement-breakpoint
CREATE TYPE "public"."equipment_condition" AS ENUM('GOOD', 'WORN', 'BROKEN', 'LOST');--> statement-breakpoint
CREATE TYPE "public"."event_floors" AS ENUM('ONE', 'TWO');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('PLANNED', 'LIVE', 'COMPLETE');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('PARTY', 'DARTY');--> statement-breakpoint
CREATE TYPE "public"."greens_status" AS ENUM('PENDING', 'APPROVED', 'DENIED');--> statement-breakpoint
CREATE TYPE "public"."guest_source" AS ENUM('TICKETING_API', 'SHEETS', 'CSV', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."guest_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED');--> statement-breakpoint
CREATE TYPE "public"."idea_kind" AS ENUM('SPECTACLE', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."idea_source" AS ENUM('MANUAL', 'APP');--> statement-breakpoint
CREATE TYPE "public"."idea_status" AS ENUM('OPEN', 'PLANNED', 'IN_PROGRESS', 'DONE', 'DROPPED');--> statement-breakpoint
CREATE TYPE "public"."metric_format" AS ENUM('NUMBER', 'PERCENT', 'CURRENCY');--> statement-breakpoint
CREATE TYPE "public"."post_channel" AS ENUM('INSTAGRAM_POST', 'INSTAGRAM_STORY', 'INSTAGRAM_REEL', 'DM_PUSH', 'POSTER');--> statement-breakpoint
CREATE TYPE "public"."stock_category" AS ENUM('SPIRIT', 'MIXER', 'SUPPLY');--> statement-breakpoint
CREATE TYPE "public"."stock_movement_kind" AS ENUM('PURCHASE', 'USED', 'COUNT', 'CORRECTION');--> statement-breakpoint
CREATE TYPE "public"."stock_unit" AS ENUM('ML', 'COUNT');--> statement-breakpoint
CREATE TYPE "public"."tactic_target" AS ENUM('GIRLS', 'GUYS', 'EVERYONE');--> statement-breakpoint
CREATE TYPE "public"."tactic_type" AS ENUM('FREE_ENTRY', 'DISCOUNT', 'EARLY_BIRD', 'DRINK_DEAL', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."tactic_verdict" AS ENUM('WORKED', 'DIDNT_WORK', 'UNCLEAR');--> statement-breakpoint
CREATE TYPE "public"."triage_action" AS ENUM('APPROVE', 'REJECT', 'SKIP', 'UNDO');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('ADMIN', 'VIEWER');--> statement-breakpoint
CREATE TABLE "access_request" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"google_sub" text,
	"picture_url" text,
	"note" text,
	"status" "access_request_status" DEFAULT 'PENDING' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by_user_id" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"token_hash" text,
	"token_expires_at" timestamp with time zone,
	CONSTRAINT "access_request_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "account" (
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"provider_account_id" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "account_provider_provider_account_id_pk" PRIMARY KEY("provider","provider_account_id")
);
--> statement-breakpoint
CREATE TABLE "allowed_email" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"role" "user_role" DEFAULT 'VIEWER' NOT NULL,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allowed_email_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "assignment" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"event_job_post_id" text NOT NULL,
	"shift_id" text NOT NULL,
	"brother_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "banned_person" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"reason" text NOT NULL,
	"incident_on" date,
	"event_id" text,
	"added_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"removed_by_user_id" text,
	"removed_at" timestamp with time zone,
	"removed_reason" text
);
--> statement-breakpoint
CREATE TABLE "brothers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"grad_class" text,
	"phone" text,
	"email" text,
	"active" boolean DEFAULT true NOT NULL,
	"competency" integer,
	"voluntary_help" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chase_owner" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"inviter_key" text NOT NULL,
	"inviter_label" text NOT NULL,
	"brother_id" text NOT NULL,
	"assigned_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_metric" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"formula" text NOT NULL,
	"format" "metric_format" DEFAULT 'NUMBER' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "document_setting" (
	"slug" text PRIMARY KEY NOT NULL,
	"drive_file_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "equipment_change" (
	"id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"event_id" text,
	"kind" "equipment_change_kind" NOT NULL,
	"quantity" integer,
	"quantity_after" integer,
	"condition" "equipment_condition" NOT NULL,
	"note" text,
	"recorded_by_user_id" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipment_item" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"theme" text DEFAULT 'General' NOT NULL,
	"quantity" integer,
	"location" text,
	"condition" "equipment_condition" DEFAULT 'GOOD' NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_job_post" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"area" text NOT NULL,
	"name" text NOT NULL,
	"brothers_required" integer DEFAULT 1 NOT NULL,
	"brothers_max" integer DEFAULT 1 NOT NULL,
	"brothers_note" text DEFAULT '' NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"edited_at" timestamp with time zone,
	"edited_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "event_metric_override" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"metric" text NOT NULL,
	"value" numeric(12, 2) NOT NULL,
	"reason" text,
	"set_by_user_id" text,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_metrics" (
	"event_id" text PRIMARY KEY NOT NULL,
	"total_invites" integer,
	"approved_guests" integer,
	"approved_revenue" numeric(10, 2),
	"submitted_revenue" numeric(10, 2),
	"walk_in_revenue" numeric(10, 2),
	"total_expenses" numeric(10, 2),
	"girls" integer,
	"guys" integer,
	"notes" text,
	"computed_from" "guest_source",
	"computed_at" timestamp with time zone,
	"data_quality_note" text,
	"data_quality_affects" jsonb
);
--> statement-breakpoint
CREATE TABLE "event_post" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"channel" "post_channel" NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"link" text,
	"task_id" text,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_pre_doors_item" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"time" text,
	"owner" text,
	"computed" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"edited_at" timestamp with time zone,
	"edited_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "event_pricing_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"label" text NOT NULL,
	"unit_price" numeric(10, 2) NOT NULL,
	"applies_to_field" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"name" text NOT NULL,
	"theme" text,
	"date" date NOT NULL,
	"type" "event_type" NOT NULL,
	"floors" "event_floors" DEFAULT 'TWO' NOT NULL,
	"status" "event_status" DEFAULT 'PLANNED' NOT NULL,
	"doors_open" timestamp with time zone,
	"doors_close" timestamp with time zone,
	"expected_guests" integer,
	"ap_password" text,
	"ap_password_set_at" timestamp with time zone,
	"ap_password_set_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_account" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"purpose" text NOT NULL,
	"kind" "account_kind" NOT NULL,
	"url" text,
	"notes" text,
	"handover_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"handover_warning" text,
	"owner_brother_id" text,
	"seed_key" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "external_account_seed_key_unique" UNIQUE("seed_key")
);
--> statement-breakpoint
CREATE TABLE "footprint_chair_removal" (
	"chair" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"removed_by" text,
	"removed_by_user_id" text,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "greens_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"normalized" text NOT NULL,
	"status" "greens_status" DEFAULT 'PENDING' NOT NULL,
	"in_source" boolean DEFAULT true NOT NULL,
	"added_in_app" boolean DEFAULT false NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_user_id" text,
	CONSTRAINT "greens_entry_normalized_unique" UNIQUE("normalized")
);
--> statement-breakpoint
CREATE TABLE "guest" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"email" text,
	"guys" integer DEFAULT 0 NOT NULL,
	"girls" integer DEFAULT 0 NOT NULL,
	"invited_by" text,
	"inviter_brother_id" text,
	"submitted_price" numeric(10, 2),
	"expected_price" numeric(10, 2),
	"status" "guest_status" DEFAULT 'PENDING' NOT NULL,
	"flags" jsonb,
	"submitted_at" timestamp with time zone,
	"source" "guest_source" NOT NULL,
	"source_id" text,
	"amount_paid" numeric(10, 2),
	"payment_confirmed" boolean DEFAULT false NOT NULL,
	"payment_confirmed_at" timestamp with time zone,
	"checked_in_at" timestamp with time zone,
	"approval_method" "approval_method",
	"manual_reason" text,
	"raw_payload" jsonb,
	"decided_at" timestamp with time zone,
	"decided_by_user_id" text,
	"skipped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "handover_item" (
	"id" text PRIMARY KEY NOT NULL,
	"handover_id" text NOT NULL,
	"template_key" text,
	"account_id" text,
	"group" text NOT NULL,
	"title" text NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"warning" text,
	"href" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"done_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "handover_progress" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"item_key" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"done_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "handover" (
	"id" text PRIMARY KEY NOT NULL,
	"from_term_id" text NOT NULL,
	"to_term_id" text NOT NULL,
	"outgoing_brother_id" text NOT NULL,
	"incoming_brother_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "handover_to_term_id_unique" UNIQUE("to_term_id")
);
--> statement-breakpoint
CREATE TABLE "idea_area" (
	"name" text PRIMARY KEY NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idea" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"source" "idea_source" NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"chair" text,
	"chair_class" text,
	"reign" text,
	"in_manual" boolean DEFAULT false NOT NULL,
	"status" "idea_status" DEFAULT 'OPEN' NOT NULL,
	"kind" "idea_kind",
	"areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"planned_term_id" text,
	"done_term_id" text,
	"owner_brother_id" text,
	"target_event_id" text,
	"note" text,
	"merged_into_key" text,
	"tags_confirmed_at" timestamp with time zone,
	"tags_confirmed_by_user_id" text,
	"settled_as" text,
	"settled_reason" text,
	"settled_by_user_id" text,
	"settled_at" timestamp with time zone,
	"updated_by_user_id" text,
	"updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "integration" (
	"key" text PRIMARY KEY NOT NULL,
	"system_name" text,
	"url" text,
	"owner_brother_id" text,
	"owner_name" text,
	"owner_contact" text,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "item_photo" (
	"id" text PRIMARY KEY NOT NULL,
	"equipment_item_id" text,
	"stock_item_id" text,
	"image" "bytea" NOT NULL,
	"mime" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"thumb" "bytea" NOT NULL,
	"bytes" integer NOT NULL,
	"is_main" boolean DEFAULT false NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_photo_one_owner" CHECK (("item_photo"."equipment_item_id" is null) <> ("item_photo"."stock_item_id" is null))
);
--> statement-breakpoint
CREATE TABLE "job_post_template" (
	"id" text PRIMARY KEY NOT NULL,
	"area" text NOT NULL,
	"name" text NOT NULL,
	"brothers_required" integer DEFAULT 1 NOT NULL,
	"brothers_max" integer DEFAULT 1 NOT NULL,
	"brothers_note" text DEFAULT '' NOT NULL,
	"description" text,
	"applies_to" "applies_to" NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "meeting_note" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"item_key" text NOT NULL,
	"brother_id" text,
	"met_on" date NOT NULL,
	"notes" text NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pre_doors_check" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"item_key" text NOT NULL,
	"brother_id" text NOT NULL,
	"checked_by_user_id" text,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_rule_template" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"unit_price" numeric(10, 2) NOT NULL,
	"applies_to_field" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"device" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sent_at" timestamp with time zone,
	CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rental_requirement" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"qty_one_floor" integer,
	"qty_two_floor" integer,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text,
	CONSTRAINT "rental_requirement_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "risk_call" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"call" text NOT NULL,
	"meaning" text NOT NULL,
	"action" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "risk_call_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "seed_baseline" (
	"key" text PRIMARY KEY NOT NULL,
	"hash" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"current_hash" text,
	"changed_at" timestamp with time zone,
	"error" text,
	"acknowledged_by" text,
	"acknowledged_by_user_id" text,
	"acknowledged_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "session" (
	"session_token" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY NOT NULL,
	"house_name" text NOT NULL,
	"house_capacity" integer NOT NULL,
	"roster_weights" jsonb,
	"last_backup_at" timestamp with time zone,
	"last_backup_by" text,
	"sync_summary" jsonb,
	"sync_summary_key" text,
	"drive_sync_locked_at" timestamp with time zone,
	"manual_checked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shift" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"label" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standard_item" (
	"id" text PRIMARY KEY NOT NULL,
	"dataset" text NOT NULL,
	"key" text NOT NULL,
	"fields" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "stock_item" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" "stock_category" NOT NULL,
	"unit" "stock_unit" NOT NULL,
	"purchase_unit" text NOT NULL,
	"unit_size" integer NOT NULL,
	"product" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_item_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "stock_movement" (
	"id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"event_id" text,
	"kind" "stock_movement_kind" NOT NULL,
	"quantity" integer NOT NULL,
	"expected" integer,
	"note" text,
	"recorded_by_user_id" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "summer_progress" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"item_key" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"done_by_user_id" text,
	"owner_brother_id" text
);
--> statement-breakpoint
CREATE TABLE "sync_change" (
	"id" text PRIMARY KEY NOT NULL,
	"dataset" text NOT NULL,
	"item_key" text NOT NULL,
	"action" "change_action" NOT NULL,
	"summary" text NOT NULL,
	"reason" text NOT NULL,
	"code" text NOT NULL,
	"created_by_user_id" text,
	"operator_name" text DEFAULT '' NOT NULL,
	"section" text,
	"paste" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"logged_at" timestamp with time zone,
	"closed_as" text,
	"resolved_reason" text,
	"resolved_by" text,
	"resolved_by_user_id" text,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "sync_change_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"dataset" text PRIMARY KEY NOT NULL,
	"agreed" jsonb NOT NULL,
	"agreed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_error" text,
	"read_at" timestamp with time zone,
	"baseline" jsonb
);
--> statement-breakpoint
CREATE TABLE "synced_document_version" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"content" text NOT NULL,
	"content_hash" text NOT NULL,
	"drive_modified_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "synced_documents" (
	"slug" text PRIMARY KEY NOT NULL,
	"content" text,
	"drive_modified_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"last_error" text,
	"content_hash" text,
	"content_changed_at" timestamp with time zone,
	"ideas_reconciled_hash" text,
	"ideas_error" text,
	"replacement_file_id" text,
	"replacement_reason" text
);
--> statement-breakpoint
CREATE TABLE "tactic" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"type" "tactic_type" NOT NULL,
	"description" text NOT NULL,
	"target" "tactic_target" NOT NULL,
	"cap" integer,
	"window_ends_at" timestamp with time zone,
	"announced_on" date,
	"announced_via" text,
	"cost_per_use" numeric(10, 2),
	"hypothesis" text NOT NULL,
	"target_metric" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_value" numeric(12, 2) NOT NULL,
	"baseline_event_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"result_notes" text,
	"verdict" "tactic_verdict",
	"verdict_reason" text,
	"decided_by_user_id" text,
	"decided_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_template" (
	"id" text PRIMARY KEY NOT NULL,
	"applies_to" "applies_to" NOT NULL,
	"day_offset" integer NOT NULL,
	"time_of_day" text,
	"title" text NOT NULL,
	"detail" text,
	"default_owner_role" text,
	"is_hard_deadline" boolean DEFAULT false NOT NULL,
	"is_provisional" boolean DEFAULT false NOT NULL,
	"link" text,
	"is_post" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "task" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"day_offset" integer NOT NULL,
	"time_of_day" text,
	"title" text NOT NULL,
	"detail" text,
	"due_at" timestamp with time zone,
	"owner_brother_id" text,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"is_hard_deadline" boolean DEFAULT false NOT NULL,
	"is_provisional" boolean DEFAULT false NOT NULL,
	"link" text,
	"is_post" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"edited_at" timestamp with time zone,
	"edited_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "term_plan" (
	"id" text PRIMARY KEY NOT NULL,
	"term_id" text NOT NULL,
	"sections" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"calendar" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"targets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "term_plan_term_id_unique" UNIQUE("term_id")
);
--> statement-breakpoint
CREATE TABLE "terms" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"social_chair_brother_id" text,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_label_unique" UNIQUE("label")
);
--> statement-breakpoint
CREATE TABLE "triage_decision" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"action" "triage_action" NOT NULL,
	"flag" text,
	"bulk" boolean DEFAULT false NOT NULL,
	"elapsed_ms" integer,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"email_verified" timestamp with time zone,
	"image" text,
	"brother_id" text,
	"role" "user_role" DEFAULT 'VIEWER' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"onboarded_at" timestamp with time zone,
	"changes_seen_at" timestamp with time zone,
	"tour_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_token" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_token_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
ALTER TABLE "access_request" ADD CONSTRAINT "access_request_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allowed_email" ADD CONSTRAINT "allowed_email_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_event_job_post_id_event_job_post_id_fk" FOREIGN KEY ("event_job_post_id") REFERENCES "public"."event_job_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_shift_id_shift_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shift"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_brother_id_brothers_id_fk" FOREIGN KEY ("brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banned_person" ADD CONSTRAINT "banned_person_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banned_person" ADD CONSTRAINT "banned_person_added_by_user_id_user_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banned_person" ADD CONSTRAINT "banned_person_removed_by_user_id_user_id_fk" FOREIGN KEY ("removed_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chase_owner" ADD CONSTRAINT "chase_owner_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chase_owner" ADD CONSTRAINT "chase_owner_brother_id_brothers_id_fk" FOREIGN KEY ("brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chase_owner" ADD CONSTRAINT "chase_owner_assigned_by_user_id_user_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_metric" ADD CONSTRAINT "custom_metric_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_setting" ADD CONSTRAINT "document_setting_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_change" ADD CONSTRAINT "equipment_change_item_id_equipment_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."equipment_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_change" ADD CONSTRAINT "equipment_change_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment_change" ADD CONSTRAINT "equipment_change_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_job_post" ADD CONSTRAINT "event_job_post_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_job_post" ADD CONSTRAINT "event_job_post_edited_by_user_id_user_id_fk" FOREIGN KEY ("edited_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_metric_override" ADD CONSTRAINT "event_metric_override_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_metric_override" ADD CONSTRAINT "event_metric_override_set_by_user_id_user_id_fk" FOREIGN KEY ("set_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_metrics" ADD CONSTRAINT "event_metrics_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_post" ADD CONSTRAINT "event_post_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_post" ADD CONSTRAINT "event_post_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_post" ADD CONSTRAINT "event_post_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_pre_doors_item" ADD CONSTRAINT "event_pre_doors_item_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_pre_doors_item" ADD CONSTRAINT "event_pre_doors_item_edited_by_user_id_user_id_fk" FOREIGN KEY ("edited_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_pricing_rule" ADD CONSTRAINT "event_pricing_rule_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_ap_password_set_by_user_id_fk" FOREIGN KEY ("ap_password_set_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_account" ADD CONSTRAINT "external_account_owner_brother_id_brothers_id_fk" FOREIGN KEY ("owner_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "footprint_chair_removal" ADD CONSTRAINT "footprint_chair_removal_removed_by_user_id_user_id_fk" FOREIGN KEY ("removed_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "greens_entry" ADD CONSTRAINT "greens_entry_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest" ADD CONSTRAINT "guest_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest" ADD CONSTRAINT "guest_inviter_brother_id_brothers_id_fk" FOREIGN KEY ("inviter_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest" ADD CONSTRAINT "guest_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item" ADD CONSTRAINT "handover_item_handover_id_handover_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."handover"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item" ADD CONSTRAINT "handover_item_account_id_external_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."external_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item" ADD CONSTRAINT "handover_item_done_by_user_id_user_id_fk" FOREIGN KEY ("done_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_progress" ADD CONSTRAINT "handover_progress_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_progress" ADD CONSTRAINT "handover_progress_done_by_user_id_user_id_fk" FOREIGN KEY ("done_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_from_term_id_terms_id_fk" FOREIGN KEY ("from_term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_to_term_id_terms_id_fk" FOREIGN KEY ("to_term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_outgoing_brother_id_brothers_id_fk" FOREIGN KEY ("outgoing_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_incoming_brother_id_brothers_id_fk" FOREIGN KEY ("incoming_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_area" ADD CONSTRAINT "idea_area_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_planned_term_id_terms_id_fk" FOREIGN KEY ("planned_term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_done_term_id_terms_id_fk" FOREIGN KEY ("done_term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_owner_brother_id_brothers_id_fk" FOREIGN KEY ("owner_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_target_event_id_event_id_fk" FOREIGN KEY ("target_event_id") REFERENCES "public"."event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_tags_confirmed_by_user_id_user_id_fk" FOREIGN KEY ("tags_confirmed_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_settled_by_user_id_user_id_fk" FOREIGN KEY ("settled_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration" ADD CONSTRAINT "integration_owner_brother_id_brothers_id_fk" FOREIGN KEY ("owner_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration" ADD CONSTRAINT "integration_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photo" ADD CONSTRAINT "item_photo_equipment_item_id_equipment_item_id_fk" FOREIGN KEY ("equipment_item_id") REFERENCES "public"."equipment_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photo" ADD CONSTRAINT "item_photo_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_photo" ADD CONSTRAINT "item_photo_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_note" ADD CONSTRAINT "meeting_note_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_note" ADD CONSTRAINT "meeting_note_brother_id_brothers_id_fk" FOREIGN KEY ("brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_note" ADD CONSTRAINT "meeting_note_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_doors_check" ADD CONSTRAINT "pre_doors_check_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_doors_check" ADD CONSTRAINT "pre_doors_check_brother_id_brothers_id_fk" FOREIGN KEY ("brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_doors_check" ADD CONSTRAINT "pre_doors_check_checked_by_user_id_user_id_fk" FOREIGN KEY ("checked_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_requirement" ADD CONSTRAINT "rental_requirement_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seed_baseline" ADD CONSTRAINT "seed_baseline_acknowledged_by_user_id_user_id_fk" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift" ADD CONSTRAINT "shift_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standard_item" ADD CONSTRAINT "standard_item_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_item_id_stock_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."stock_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summer_progress" ADD CONSTRAINT "summer_progress_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summer_progress" ADD CONSTRAINT "summer_progress_done_by_user_id_user_id_fk" FOREIGN KEY ("done_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summer_progress" ADD CONSTRAINT "summer_progress_owner_brother_id_brothers_id_fk" FOREIGN KEY ("owner_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_change" ADD CONSTRAINT "sync_change_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_change" ADD CONSTRAINT "sync_change_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_owner_brother_id_brothers_id_fk" FOREIGN KEY ("owner_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_edited_by_user_id_user_id_fk" FOREIGN KEY ("edited_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_plan" ADD CONSTRAINT "term_plan_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "term_plan" ADD CONSTRAINT "term_plan_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms" ADD CONSTRAINT "terms_social_chair_brother_id_brothers_id_fk" FOREIGN KEY ("social_chair_brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "triage_decision" ADD CONSTRAINT "triage_decision_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "triage_decision" ADD CONSTRAINT "triage_decision_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "triage_decision" ADD CONSTRAINT "triage_decision_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_brother_id_brothers_id_fk" FOREIGN KEY ("brother_id") REFERENCES "public"."brothers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_request_status_idx" ON "access_request" USING btree ("status");--> statement-breakpoint
CREATE INDEX "access_request_token_idx" ON "access_request" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_post_shift_brother_idx" ON "assignment" USING btree ("event_job_post_id","shift_id","brother_id");--> statement-breakpoint
CREATE INDEX "assignment_event_idx" ON "assignment" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "banned_person_name_idx" ON "banned_person" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "chase_owner_term_inviter_idx" ON "chase_owner" USING btree ("term_id","inviter_key");--> statement-breakpoint
CREATE INDEX "equipment_change_item_idx" ON "equipment_change" USING btree ("item_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "equipment_item_theme_name_idx" ON "equipment_item" USING btree ("theme","name");--> statement-breakpoint
CREATE UNIQUE INDEX "event_metric_override_event_metric_idx" ON "event_metric_override" USING btree ("event_id","metric");--> statement-breakpoint
CREATE UNIQUE INDEX "event_metrics_event_id_idx" ON "event_metrics" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_post_event_idx" ON "event_post" USING btree ("event_id","posted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "event_pre_doors_item_key_idx" ON "event_pre_doors_item" USING btree ("event_id","key");--> statement-breakpoint
CREATE INDEX "guest_event_idx" ON "guest" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "guest_event_status_idx" ON "guest" USING btree ("event_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_event_source_id_idx" ON "guest" USING btree ("event_id","source","source_id") WHERE "guest"."source_id" is not null;--> statement-breakpoint
CREATE INDEX "handover_item_handover_idx" ON "handover_item" USING btree ("handover_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "handover_term_item_idx" ON "handover_progress" USING btree ("term_id","item_key");--> statement-breakpoint
CREATE INDEX "item_photo_equipment_idx" ON "item_photo" USING btree ("equipment_item_id");--> statement-breakpoint
CREATE INDEX "item_photo_stock_idx" ON "item_photo" USING btree ("stock_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "item_photo_equipment_main_idx" ON "item_photo" USING btree ("equipment_item_id") WHERE "item_photo"."is_main";--> statement-breakpoint
CREATE UNIQUE INDEX "item_photo_stock_main_idx" ON "item_photo" USING btree ("stock_item_id") WHERE "item_photo"."is_main";--> statement-breakpoint
CREATE INDEX "meeting_note_term_idx" ON "meeting_note" USING btree ("term_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pre_doors_event_item_idx" ON "pre_doors_check" USING btree ("event_id","item_key");--> statement-breakpoint
CREATE INDEX "push_subscription_user_idx" ON "push_subscription" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "standard_item_dataset_key_idx" ON "standard_item" USING btree ("dataset","key");--> statement-breakpoint
CREATE INDEX "stock_movement_item_idx" ON "stock_movement" USING btree ("item_id","recorded_at");--> statement-breakpoint
CREATE INDEX "stock_movement_event_idx" ON "stock_movement" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "summer_term_item_idx" ON "summer_progress" USING btree ("term_id","item_key");--> statement-breakpoint
CREATE INDEX "synced_document_version_slug_idx" ON "synced_document_version" USING btree ("slug","synced_at");--> statement-breakpoint
CREATE INDEX "tactic_event_idx" ON "tactic" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "task_event_offset_idx" ON "task" USING btree ("event_id","day_offset");--> statement-breakpoint
CREATE INDEX "triage_decision_event_idx" ON "triage_decision" USING btree ("event_id");--> statement-breakpoint
-- The idea board's areas, with the keywords that suggest each one.
INSERT INTO "idea_area" ("name", "keywords", "sort_order") VALUES
  ('door', '["door","entry","entrance","check-in","guest list","line","wristband","bracelet","scan"]', 0),
  ('coat check', '["coat","hanger","coat check"]', 1),
  ('pricing', '["price","pricing","tier","early bird","tariff"]', 2),
  ('ticketing', '["ticket","ticketing","qr","payment","e-transfer"]', 3),
  ('production', '["decoration","decorations","lighting","lights","stage","sound","dj","photo","backdrop","setup","theme","simulator","simulate"]', 4),
  ('safety', '["safety","risk","drill","police","lock","evacuation","altercation"]', 5),
  ('social media', '["instagram","social","poster","posters","dm","dms","analytics","followers"]', 6),
  ('house', '["floor","pool table","house","furniture","mat","mats"]', 7),
  ('operations', '["checklist","roster","tracker","inventory","equipment","process","named"]', 8),
  ('feedback', '["feedback","survey","playlist","reflect"]', 9),
  ('darties', '["darty","darties","yard"]', 10)
ON CONFLICT DO NOTHING;
