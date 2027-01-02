export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          account_email: string | null;
          account_id: string | null;
          action: string;
          actor_email: string;
          actor_id: string | null;
          created_at: string;
          details: NonNullable<Json>;
          hostel_id: string | null;
          hostel_name: string | null;
          id: number;
          reason: string | null;
          request_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_email?: string | null;
          account_id?: string | null;
          action: string;
          actor_email: string;
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          hostel_id?: string | null;
          hostel_name?: string | null;
          id?: never;
          reason?: string | null;
          request_id?: string | null;
        };
        Update: {
          account_email?: string | null;
          account_id?: string | null;
          action?: string;
          actor_email?: string;
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          hostel_id?: string | null;
          hostel_name?: string | null;
          id?: never;
          reason?: string | null;
          request_id?: string | null;
        };
        Relationships: [];
      };
      allocation_events: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_name: string | null;
          allocation_id: string;
          bed_id: string;
          created_at: string;
          effective_date: string;
          hostel_id: string;
          id: number;
          new_state: NonNullable<Json>;
          previous_state: Json | null;
          resident_id: string;
          room_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_name?: string | null;
          allocation_id: string;
          bed_id: string;
          created_at?: string;
          effective_date: string;
          hostel_id: string;
          id?: never;
          new_state: NonNullable<Json>;
          previous_state?: Json | null;
          resident_id: string;
          room_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_name?: string | null;
          allocation_id?: string;
          bed_id?: string;
          created_at?: string;
          effective_date?: string;
          hostel_id?: string;
          id?: never;
          new_state?: NonNullable<Json>;
          previous_state?: Json | null;
          resident_id?: string;
          room_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "allocation_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_events_allocation_fkey";
            columns: ["hostel_id", "allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "bed_states";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "beds";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocation_events_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocation_events_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      allocations: {
        Row: {
          bed_id: string;
          created_at: string;
          created_by: string;
          end_date: string | null;
          hostel_id: string;
          id: string;
          rent_override: number | null;
          resident_id: string;
          room_id: string;
          start_date: string;
          updated_at: string;
          vacate_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          bed_id: string;
          created_at?: string;
          created_by?: string;
          end_date?: string | null;
          hostel_id: string;
          id?: string;
          rent_override?: number | null;
          resident_id: string;
          room_id: string;
          start_date: string;
          updated_at?: string;
          vacate_reason?: string | null;
        };
        Update: {
          bed_id?: string;
          created_at?: string;
          created_by?: string;
          end_date?: string | null;
          hostel_id?: string;
          id?: string;
          rent_override?: number | null;
          resident_id?: string;
          room_id?: string;
          start_date?: string;
          updated_at?: string;
          vacate_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "allocations_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "bed_states";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocations_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "beds";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocations_bed_in_room_fkey";
            columns: ["room_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "bed_states";
            referencedColumns: ["room_id", "id"];
          },
          {
            foreignKeyName: "allocations_bed_in_room_fkey";
            columns: ["room_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "beds";
            referencedColumns: ["room_id", "id"];
          },
          {
            foreignKeyName: "allocations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocations_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "allocations_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocations_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocations_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "allocations_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      announcement_dismissals: {
        Row: {
          announcement_id: string;
          dismissed_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          announcement_id: string;
          dismissed_at?: string;
          user_id?: string;
        };
        Update: {
          announcement_id?: string;
          dismissed_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcement_dismissals_announcement_id_fkey";
            columns: ["announcement_id"];
            isOneToOne: false;
            referencedRelation: "announcements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcement_dismissals_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          created_at: string;
          created_by: string | null;
          ends_at: string;
          id: string;
          message: string;
          severity: string;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          ends_at: string;
          id?: string;
          message: string;
          severity?: string;
          starts_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          ends_at?: string;
          id?: string;
          message?: string;
          severity?: string;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      beds: {
        Row: {
          archived_at: string | null;
          bed_label: string;
          created_at: string;
          hostel_id: string;
          id: string;
          room_id: string;
          status: string;
          status_changed_at: string | null;
          status_changed_by: string | null;
          status_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          bed_label: string;
          created_at?: string;
          hostel_id: string;
          id?: string;
          room_id: string;
          status?: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          bed_label?: string;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          room_id?: string;
          status?: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "beds_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "beds_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "beds_status_changed_by_fkey";
            columns: ["status_changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_gateway_events: {
        Row: {
          event_id: string;
          event_type: string;
          gateway_subscription_id: string | null;
          kind: string;
          received_at: string;
          result: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          event_type: string;
          gateway_subscription_id?: string | null;
          kind: string;
          received_at?: string;
          result: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          gateway_subscription_id?: string | null;
          kind?: string;
          received_at?: string;
          result?: string;
        };
        Relationships: [];
      };
      billing_profiles: {
        Row: {
          address: string;
          billing_email: string | null;
          gstin: string | null;
          legal_name: string;
          owner_id: string;
          state_code: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          billing_email?: string | null;
          gstin?: string | null;
          legal_name: string;
          owner_id?: string;
          state_code: string;
          updated_at?: string;
        };
        Update: {
          address?: string;
          billing_email?: string | null;
          gstin?: string | null;
          legal_name?: string;
          owner_id?: string;
          state_code?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "billing_profiles_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_settings: {
        Row: {
          free_for_all: boolean;
          grace_days: number;
          gst_rate_bps: number;
          id: boolean;
          sac_code: string;
          seller_address: string | null;
          seller_email: string | null;
          seller_gstin: string | null;
          seller_legal_name: string | null;
          seller_state_code: string | null;
          terms_version: string;
          trial_days: number;
          trial_plan_code: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          free_for_all?: boolean;
          grace_days?: number;
          gst_rate_bps?: number;
          id?: boolean;
          sac_code?: string;
          seller_address?: string | null;
          seller_email?: string | null;
          seller_gstin?: string | null;
          seller_legal_name?: string | null;
          seller_state_code?: string | null;
          terms_version?: string;
          trial_days?: number;
          trial_plan_code?: string;
          updated_at?: string;
        };
        Update: {
          free_for_all?: boolean;
          grace_days?: number;
          gst_rate_bps?: number;
          id?: boolean;
          sac_code?: string;
          seller_address?: string | null;
          seller_email?: string | null;
          seller_gstin?: string | null;
          seller_legal_name?: string | null;
          seller_state_code?: string | null;
          terms_version?: string;
          trial_days?: number;
          trial_plan_code?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      complaint_attachments: {
        Row: {
          complaint_id: string;
          created_at: string;
          hostel_id: string;
          id: string;
          kind: string;
          path: string;
          source: string;
          uploaded_by: string | null;
          uploaded_by_name: string;
        };
        ComputedFields: never;
        Insert: {
          complaint_id: string;
          created_at?: string;
          hostel_id: string;
          id?: string;
          kind: string;
          path: string;
          source: string;
          uploaded_by?: string | null;
          uploaded_by_name: string;
        };
        Update: {
          complaint_id?: string;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          kind?: string;
          path?: string;
          source?: string;
          uploaded_by?: string | null;
          uploaded_by_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "complaint_attachments_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaint_list";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_attachments_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaints";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_attachments_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      complaint_categories: {
        Row: {
          active: boolean;
          auto_route: boolean;
          created_at: string;
          hostel_id: string;
          id: string;
          name: string;
          trade: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          auto_route?: boolean;
          created_at?: string;
          hostel_id: string;
          id?: string;
          name: string;
          trade: string;
        };
        Update: {
          active?: boolean;
          auto_route?: boolean;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          name?: string;
          trade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "complaint_categories_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      complaint_events: {
        Row: {
          actor_id: string | null;
          actor_name: string;
          complaint_id: string;
          created_at: string;
          from_status: string | null;
          hostel_id: string;
          id: number;
          kind: string;
          note: string | null;
          to_status: string | null;
          worker_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_name: string;
          complaint_id: string;
          created_at?: string;
          from_status?: string | null;
          hostel_id: string;
          id?: never;
          kind: string;
          note?: string | null;
          to_status?: string | null;
          worker_id?: string | null;
        };
        Update: {
          actor_id?: string | null;
          actor_name?: string;
          complaint_id?: string;
          created_at?: string;
          from_status?: string | null;
          hostel_id?: string;
          id?: never;
          kind?: string;
          note?: string | null;
          to_status?: string | null;
          worker_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "complaint_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaint_events_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaint_list";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_events_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaints";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_events_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaint_events_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      complaint_job_links: {
        Row: {
          accepted_at: string | null;
          complaint_id: string;
          created_at: string;
          created_by: string | null;
          hostel_id: string;
          id: string;
          last_seen_at: string | null;
          revoked_at: string | null;
          token_hash: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          complaint_id: string;
          created_at?: string;
          created_by?: string | null;
          hostel_id: string;
          id?: string;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          token_hash: string;
          worker_id: string;
        };
        Update: {
          accepted_at?: string | null;
          complaint_id?: string;
          created_at?: string;
          created_by?: string | null;
          hostel_id?: string;
          id?: string;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          token_hash?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "complaint_job_links_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaint_list";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_job_links_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaints";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaint_job_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaint_job_links_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      complaint_targets: {
        Row: {
          hostel_id: string;
          priority: string;
          resolve_minutes: number;
          respond_minutes: number;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          priority: string;
          resolve_minutes: number;
          respond_minutes: number;
        };
        Update: {
          hostel_id?: string;
          priority?: string;
          resolve_minutes?: number;
          respond_minutes?: number;
        };
        Relationships: [
          {
            foreignKeyName: "complaint_targets_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      complaints: {
        Row: {
          area: string | null;
          assigned_at: string | null;
          bed_id: string | null;
          category_id: string;
          charge_resident_id: string | null;
          closed_at: string | null;
          created_at: string;
          description: string | null;
          escalated_at: string | null;
          held_seconds: number;
          held_since: string | null;
          hold_reason: string | null;
          hostel_id: string;
          id: string;
          kind: string;
          labour_cost: number;
          material_cost: number;
          needs_worker: boolean;
          number: number;
          owner_alerted_at: string | null;
          payer: string;
          priority: string;
          raised_by: string | null;
          raised_by_name: string | null;
          resident_charge_id: string | null;
          resident_confirmed_at: string | null;
          resident_feedback: string | null;
          resident_id: string | null;
          resident_rating: number | null;
          resolved_at: string | null;
          responded_at: string | null;
          room_id: string | null;
          schedule_id: string | null;
          share_resident_phone: boolean;
          source: string;
          status: string;
          title: string;
          updated_at: string;
          vendor_charge: number;
          via_link: boolean;
          worker_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          area?: string | null;
          assigned_at?: string | null;
          bed_id?: string | null;
          category_id: string;
          charge_resident_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          description?: string | null;
          escalated_at?: string | null;
          held_seconds?: number;
          held_since?: string | null;
          hold_reason?: string | null;
          hostel_id: string;
          id?: string;
          kind?: string;
          labour_cost?: number;
          material_cost?: number;
          needs_worker?: boolean;
          number: number;
          owner_alerted_at?: string | null;
          payer?: string;
          priority?: string;
          raised_by?: string | null;
          raised_by_name?: string | null;
          resident_charge_id?: string | null;
          resident_confirmed_at?: string | null;
          resident_feedback?: string | null;
          resident_id?: string | null;
          resident_rating?: number | null;
          resolved_at?: string | null;
          responded_at?: string | null;
          room_id?: string | null;
          schedule_id?: string | null;
          share_resident_phone?: boolean;
          source?: string;
          status?: string;
          title: string;
          updated_at?: string;
          vendor_charge?: number;
          via_link?: boolean;
          worker_id?: string | null;
        };
        Update: {
          area?: string | null;
          assigned_at?: string | null;
          bed_id?: string | null;
          category_id?: string;
          charge_resident_id?: string | null;
          closed_at?: string | null;
          created_at?: string;
          description?: string | null;
          escalated_at?: string | null;
          held_seconds?: number;
          held_since?: string | null;
          hold_reason?: string | null;
          hostel_id?: string;
          id?: string;
          kind?: string;
          labour_cost?: number;
          material_cost?: number;
          needs_worker?: boolean;
          number?: number;
          owner_alerted_at?: string | null;
          payer?: string;
          priority?: string;
          raised_by?: string | null;
          raised_by_name?: string | null;
          resident_charge_id?: string | null;
          resident_confirmed_at?: string | null;
          resident_feedback?: string | null;
          resident_id?: string | null;
          resident_rating?: number | null;
          resolved_at?: string | null;
          responded_at?: string | null;
          room_id?: string | null;
          schedule_id?: string | null;
          share_resident_phone?: boolean;
          source?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          vendor_charge?: number;
          via_link?: boolean;
          worker_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "complaints_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "bed_states";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "beds";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_category_fkey";
            columns: ["hostel_id", "category_id"];
            isOneToOne: false;
            referencedRelation: "complaint_categories";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_charge_resident_fkey";
            columns: ["hostel_id", "charge_resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_charge_resident_fkey";
            columns: ["hostel_id", "charge_resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaints_raised_by_fkey";
            columns: ["raised_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaints_resident_charge_fkey";
            columns: ["hostel_id", "resident_charge_id"];
            isOneToOne: false;
            referencedRelation: "resident_charges";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_schedule_fkey";
            columns: ["hostel_id", "schedule_id"];
            isOneToOne: false;
            referencedRelation: "maintenance_schedules";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      coupon_redemptions: {
        Row: {
          coupon_id: string;
          created_at: string;
          gateway_subscription_id: string | null;
          id: string;
          owner_id: string;
          subscription_id: string;
        };
        ComputedFields: never;
        Insert: {
          coupon_id: string;
          created_at?: string;
          gateway_subscription_id?: string | null;
          id?: string;
          owner_id: string;
          subscription_id: string;
        };
        Update: {
          coupon_id?: string;
          created_at?: string;
          gateway_subscription_id?: string | null;
          id?: string;
          owner_id?: string;
          subscription_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          active: boolean;
          amount_off: number | null;
          code: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          duration: string;
          duration_cycles: number | null;
          gateway_offer_id: string | null;
          id: string;
          max_redemptions: number | null;
          percent_off: number | null;
          redeem_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          amount_off?: number | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          duration: string;
          duration_cycles?: number | null;
          gateway_offer_id?: string | null;
          id?: string;
          max_redemptions?: number | null;
          percent_off?: number | null;
          redeem_by?: string | null;
        };
        Update: {
          active?: boolean;
          amount_off?: number | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          duration?: string;
          duration_cycles?: number | null;
          gateway_offer_id?: string | null;
          id?: string;
          max_redemptions?: number | null;
          percent_off?: number | null;
          redeem_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "coupons_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      data_requests: {
        Row: {
          completed_at: string | null;
          created_at: string;
          hostel_id: string | null;
          id: string;
          kind: string;
          owner_id: string;
          reason: string | null;
          requested_by: string | null;
          resident_id: string | null;
          scheduled_for: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          hostel_id?: string | null;
          id?: string;
          kind: string;
          owner_id: string;
          reason?: string | null;
          requested_by?: string | null;
          resident_id?: string | null;
          scheduled_for?: string | null;
          status: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          hostel_id?: string | null;
          id?: string;
          kind?: string;
          owner_id?: string;
          reason?: string | null;
          requested_by?: string | null;
          resident_id?: string | null;
          scheduled_for?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "data_requests_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "data_requests_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "data_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      deposit_amounts: {
        Row: {
          amount: number;
          hostel_id: string;
          sharing_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          hostel_id: string;
          sharing_type: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          hostel_id?: string;
          sharing_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposit_amounts_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      deposit_ledger: {
        Row: {
          amount: number;
          created_at: string;
          hostel_id: string;
          id: string;
          invoice_id: string | null;
          kind: string;
          mode: string | null;
          note: string | null;
          number: string | null;
          paid_at: string;
          payment_id: string | null;
          recorded_by: string | null;
          reference: string | null;
          resident_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          hostel_id: string;
          id?: string;
          invoice_id?: string | null;
          kind: string;
          mode?: string | null;
          note?: string | null;
          number?: string | null;
          paid_at?: string;
          payment_id?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          resident_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          invoice_id?: string | null;
          kind?: string;
          mode?: string | null;
          note?: string | null;
          number?: string | null;
          paid_at?: string;
          payment_id?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          resident_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deposit_ledger_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposit_ledger_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "deposit_ledger_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "deposit_ledger_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposit_ledger_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "deposit_ledger_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      discounts: {
        Row: {
          amount: number | null;
          created_at: string;
          created_by: string | null;
          fee_head_id: string | null;
          from_month: string;
          hostel_id: string;
          id: string;
          percent: number | null;
          reason: string;
          resident_id: string;
          to_month: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          fee_head_id?: string | null;
          from_month: string;
          hostel_id: string;
          id?: string;
          percent?: number | null;
          reason: string;
          resident_id: string;
          to_month?: string | null;
          updated_at?: string;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          created_by?: string | null;
          fee_head_id?: string | null;
          from_month?: string;
          hostel_id?: string;
          id?: string;
          percent?: number | null;
          reason?: string;
          resident_id?: string;
          to_month?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "discounts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "discounts_head_fkey";
            columns: ["hostel_id", "fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "discounts_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "discounts_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "discounts_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      electricity_rates: {
        Row: {
          hostel_id: string;
          unit_rate: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          unit_rate: number;
          updated_at?: string;
        };
        Update: {
          hostel_id?: string;
          unit_rate?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "electricity_rates_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: true;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      email_outbox: {
        Row: {
          attempts: number;
          body: string;
          created_at: string;
          dedupe_key: string | null;
          id: string;
          kind: string;
          last_error: string | null;
          sent_at: string | null;
          subject: string;
          to_email: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          body: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind: string;
          last_error?: string | null;
          sent_at?: string | null;
          subject: string;
          to_email: string;
        };
        Update: {
          attempts?: number;
          body?: string;
          created_at?: string;
          dedupe_key?: string | null;
          id?: string;
          kind?: string;
          last_error?: string | null;
          sent_at?: string | null;
          subject?: string;
          to_email?: string;
        };
        Relationships: [];
      };
      enquiries: {
        Row: {
          closed_at: string | null;
          created_at: string;
          follow_up_on: string;
          full_name: string;
          hostel_id: string;
          id: string;
          move_in_on: string | null;
          note: string | null;
          outcome: string | null;
          phone: string;
          recorded_by: string | null;
          recorded_by_name: string | null;
          sharing_type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          created_at?: string;
          follow_up_on: string;
          full_name: string;
          hostel_id: string;
          id?: string;
          move_in_on?: string | null;
          note?: string | null;
          outcome?: string | null;
          phone: string;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          sharing_type?: string | null;
          updated_at?: string;
        };
        Update: {
          closed_at?: string | null;
          created_at?: string;
          follow_up_on?: string;
          full_name?: string;
          hostel_id?: string;
          id?: string;
          move_in_on?: string | null;
          note?: string | null;
          outcome?: string | null;
          phone?: string;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          sharing_type?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enquiries_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enquiries_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          amount: number;
          category: string;
          created_at: string;
          hostel_id: string;
          id: string;
          mode: string;
          note: string | null;
          paid_to: string | null;
          recorded_by: string | null;
          recorded_by_name: string | null;
          reference: string | null;
          spent_on: string;
          staff_record_id: string | null;
          void_reason: string | null;
          voided_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          category: string;
          created_at?: string;
          hostel_id: string;
          id?: string;
          mode: string;
          note?: string | null;
          paid_to?: string | null;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          reference?: string | null;
          spent_on: string;
          staff_record_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
        };
        Update: {
          amount?: number;
          category?: string;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          mode?: string;
          note?: string | null;
          paid_to?: string | null;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          reference?: string | null;
          spent_on?: string;
          staff_record_id?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expenses_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_staff_record_fkey";
            columns: ["hostel_id", "staff_record_id"];
            isOneToOne: false;
            referencedRelation: "staff_records";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      fee_head_rates: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          fee_head_id: string;
          hostel_id: string;
          id: string;
          sharing_type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          fee_head_id: string;
          hostel_id: string;
          id?: string;
          sharing_type?: string | null;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          fee_head_id?: string;
          hostel_id?: string;
          id?: string;
          sharing_type?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_head_rates_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_head_rates_head_fkey";
            columns: ["hostel_id", "fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      fee_heads: {
        Row: {
          active: boolean;
          billing: string;
          charge_on_first_stay: boolean;
          created_at: string;
          created_by: string | null;
          gst_rate_bps: number;
          hostel_id: string;
          id: string;
          name: string;
          pricing: string;
          sac_code: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          billing: string;
          charge_on_first_stay?: boolean;
          created_at?: string;
          created_by?: string | null;
          gst_rate_bps?: number;
          hostel_id: string;
          id?: string;
          name: string;
          pricing: string;
          sac_code?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          billing?: string;
          charge_on_first_stay?: boolean;
          created_at?: string;
          created_by?: string | null;
          gst_rate_bps?: number;
          hostel_id?: string;
          id?: string;
          name?: string;
          pricing?: string;
          sac_code?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_heads_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_heads_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_structures: {
        Row: {
          created_at: string;
          created_by: string | null;
          effective_from: string;
          effective_to: string | null;
          hostel_id: string;
          id: string;
          monthly_amount: number;
          sharing_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          effective_to?: string | null;
          hostel_id: string;
          id?: string;
          monthly_amount: number;
          sharing_type: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          effective_to?: string | null;
          hostel_id?: string;
          id?: string;
          monthly_amount?: number;
          sharing_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_structures_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_structures_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      file_deletions: {
        Row: {
          attempts: number;
          bucket: string;
          created_at: string;
          id: string;
          path: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          bucket: string;
          created_at?: string;
          id?: string;
          path: string;
        };
        Update: {
          attempts?: number;
          bucket?: string;
          created_at?: string;
          id?: string;
          path?: string;
        };
        Relationships: [];
      };
      gateway_payments: {
        Row: {
          amount: number;
          credit_id: string | null;
          fee: number | null;
          gateway_payment_id: string;
          hostel_id: string;
          id: string;
          invoice_id: string | null;
          method: string | null;
          note: string | null;
          payment_id: string | null;
          payment_link_id: string | null;
          received_at: string;
          refunded_amount: number;
          resident_id: string | null;
          status: string;
          tax: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          credit_id?: string | null;
          fee?: number | null;
          gateway_payment_id: string;
          hostel_id: string;
          id?: string;
          invoice_id?: string | null;
          method?: string | null;
          note?: string | null;
          payment_id?: string | null;
          payment_link_id?: string | null;
          received_at?: string;
          refunded_amount?: number;
          resident_id?: string | null;
          status: string;
          tax?: number | null;
        };
        Update: {
          amount?: number;
          credit_id?: string | null;
          fee?: number | null;
          gateway_payment_id?: string;
          hostel_id?: string;
          id?: string;
          invoice_id?: string | null;
          method?: string | null;
          note?: string | null;
          payment_id?: string | null;
          payment_link_id?: string | null;
          received_at?: string;
          refunded_amount?: number;
          resident_id?: string | null;
          status?: string;
          tax?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "gateway_payments_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gateway_payments_link_fkey";
            columns: ["hostel_id", "payment_link_id"];
            isOneToOne: false;
            referencedRelation: "payment_links";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      gateway_plans: {
        Row: {
          amount: number;
          billing_interval: string;
          created_at: string;
          gateway_plan_id: string;
          plan_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          billing_interval: string;
          created_at?: string;
          gateway_plan_id: string;
          plan_id: string;
        };
        Update: {
          amount?: number;
          billing_interval?: string;
          created_at?: string;
          gateway_plan_id?: string;
          plan_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gateway_plans_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      gateway_refunds: {
        Row: {
          amount: number;
          created_at: string;
          gateway_payment_id: string;
          gateway_refund_id: string;
          hostel_id: string;
          mirrored: string;
          note: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          gateway_payment_id: string;
          gateway_refund_id: string;
          hostel_id: string;
          mirrored: string;
          note?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          gateway_payment_id?: string;
          gateway_refund_id?: string;
          hostel_id?: string;
          mirrored?: string;
          note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gateway_refunds_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      gateway_settlements: {
        Row: {
          amount: number;
          fees: number;
          gateway_settlement_id: string;
          hostel_id: string;
          settled_at: string;
          tax: number;
          utr: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          fees?: number;
          gateway_settlement_id: string;
          hostel_id: string;
          settled_at: string;
          tax?: number;
          utr?: string | null;
        };
        Update: {
          amount?: number;
          fees?: number;
          gateway_settlement_id?: string;
          hostel_id?: string;
          settled_at?: string;
          tax?: number;
          utr?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "gateway_settlements_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      gateway_webhook_events: {
        Row: {
          event_id: string;
          event_type: string;
          hostel_id: string;
          received_at: string;
          result: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          event_type: string;
          hostel_id: string;
          received_at?: string;
          result: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          hostel_id?: string;
          received_at?: string;
          result?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gateway_webhook_events_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      hostel_notices: {
        Row: {
          body: string | null;
          created_at: string;
          created_by: string | null;
          file_path: string | null;
          hostel_id: string;
          id: string;
          kind: string;
          pinned: boolean;
          removed_at: string | null;
          show_until: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          file_path?: string | null;
          hostel_id: string;
          id?: string;
          kind: string;
          pinned?: boolean;
          removed_at?: string | null;
          show_until?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          file_path?: string | null;
          hostel_id?: string;
          id?: string;
          kind?: string;
          pinned?: boolean;
          removed_at?: string | null;
          show_until?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hostel_notices_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hostel_notices_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      hostels: {
        Row: {
          address: string | null;
          alt_phone: string | null;
          city: string | null;
          created_at: string;
          email: string | null;
          floors: number | null;
          gstin: string | null;
          id: string;
          name: string;
          owner_id: string;
          phone: string;
          pincode: string | null;
          rent_gst_rate_bps: number;
          rent_sac_code: string | null;
          resident_complaints_enabled: boolean;
          resident_confirm_days: number;
          slug: string;
          state: string | null;
          status: string;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          alt_phone?: string | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          floors?: number | null;
          gstin?: string | null;
          id?: string;
          name: string;
          owner_id?: string;
          phone: string;
          pincode?: string | null;
          rent_gst_rate_bps?: number;
          rent_sac_code?: string | null;
          resident_complaints_enabled?: boolean;
          resident_confirm_days?: number;
          slug?: string;
          state?: string | null;
          status?: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          alt_phone?: string | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          floors?: number | null;
          gstin?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          phone?: string;
          pincode?: string | null;
          rent_gst_rate_bps?: number;
          rent_sac_code?: string | null;
          resident_complaints_enabled?: boolean;
          resident_confirm_days?: number;
          slug?: string;
          state?: string | null;
          status?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hostels_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_lines: {
        Row: {
          amount: number;
          cgst: number;
          charge_id: string | null;
          created_at: string;
          description: string;
          detail: NonNullable<Json>;
          discount_id: string | null;
          fee_head_id: string | null;
          gst_rate_bps: number;
          hostel_id: string;
          id: string;
          invoice_id: string;
          kind: string;
          position: number;
          sac_code: string | null;
          sgst: number;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cgst?: number;
          charge_id?: string | null;
          created_at?: string;
          description: string;
          detail?: NonNullable<Json>;
          discount_id?: string | null;
          fee_head_id?: string | null;
          gst_rate_bps?: number;
          hostel_id: string;
          id?: string;
          invoice_id: string;
          kind: string;
          position: number;
          sac_code?: string | null;
          sgst?: number;
        };
        Update: {
          amount?: number;
          cgst?: number;
          charge_id?: string | null;
          created_at?: string;
          description?: string;
          detail?: NonNullable<Json>;
          discount_id?: string | null;
          fee_head_id?: string | null;
          gst_rate_bps?: number;
          hostel_id?: string;
          id?: string;
          invoice_id?: string;
          kind?: string;
          position?: number;
          sac_code?: string | null;
          sgst?: number;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_lines_charge_fkey";
            columns: ["hostel_id", "charge_id"];
            isOneToOne: false;
            referencedRelation: "resident_charges";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoice_lines_discount_fkey";
            columns: ["hostel_id", "discount_id"];
            isOneToOne: false;
            referencedRelation: "discounts";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoice_lines_head_fkey";
            columns: ["hostel_id", "fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoice_lines_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoice_lines_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      invoices: {
        Row: {
          allocation_id: string | null;
          amount: number;
          breakdown: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          due_date: string;
          hostel_id: string;
          id: string;
          kind: string;
          number: string;
          period_month: string;
          resident_id: string;
          status: string;
          updated_at: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          allocation_id?: string | null;
          amount: number;
          breakdown?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          due_date: string;
          hostel_id: string;
          id?: string;
          kind?: string;
          number?: string;
          period_month: string;
          resident_id: string;
          status?: string;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          allocation_id?: string | null;
          amount?: number;
          breakdown?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          due_date?: string;
          hostel_id?: string;
          id?: string;
          kind?: string;
          number?: string;
          period_month?: string;
          resident_id?: string;
          status?: string;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_allocation_fkey";
            columns: ["hostel_id", "allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      late_fee_rules: {
        Row: {
          active: boolean;
          amount: number;
          cap: number | null;
          grace_days: number;
          hostel_id: string;
          kind: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          amount: number;
          cap?: number | null;
          grace_days?: number;
          hostel_id: string;
          kind: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          amount?: number;
          cap?: number | null;
          grace_days?: number;
          hostel_id?: string;
          kind?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "late_fee_rules_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: true;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      leaving_notices: {
        Row: {
          confirmed_at: string | null;
          confirmed_by_name: string | null;
          created_at: string;
          ended_at: string | null;
          hostel_id: string;
          id: string;
          leave_on: string;
          note: string | null;
          resident_id: string;
          told_by: string;
        };
        ComputedFields: never;
        Insert: {
          confirmed_at?: string | null;
          confirmed_by_name?: string | null;
          created_at?: string;
          ended_at?: string | null;
          hostel_id: string;
          id?: string;
          leave_on: string;
          note?: string | null;
          resident_id: string;
          told_by: string;
        };
        Update: {
          confirmed_at?: string | null;
          confirmed_by_name?: string | null;
          created_at?: string;
          ended_at?: string | null;
          hostel_id?: string;
          id?: string;
          leave_on?: string;
          note?: string | null;
          resident_id?: string;
          told_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leaving_notices_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leaving_notices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "leaving_notices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      maintenance_schedules: {
        Row: {
          active: boolean;
          area: string | null;
          category_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          every: number;
          hostel_id: string;
          id: string;
          next_due: string;
          priority: string;
          room_id: string | null;
          title: string;
          unit: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          area?: string | null;
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          every: number;
          hostel_id: string;
          id?: string;
          next_due: string;
          priority?: string;
          room_id?: string | null;
          title: string;
          unit: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          area?: string | null;
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          every?: number;
          hostel_id?: string;
          id?: string;
          next_due?: string;
          priority?: string;
          room_id?: string | null;
          title?: string;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_schedules_category_fkey";
            columns: ["hostel_id", "category_id"];
            isOneToOne: false;
            referencedRelation: "complaint_categories";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "maintenance_schedules_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_schedules_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_schedules_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "maintenance_schedules_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      meal_attendance: {
        Row: {
          hostel_id: string;
          marked_at: string;
          meal: string;
          meal_date: string;
          resident_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          marked_at?: string;
          meal: string;
          meal_date: string;
          resident_id: string;
          status: string;
        };
        Update: {
          hostel_id?: string;
          marked_at?: string;
          meal?: string;
          meal_date?: string;
          resident_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meal_attendance_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meal_attendance_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "meal_attendance_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      meal_menus: {
        Row: {
          hostel_id: string;
          items: string;
          meal: string;
          updated_at: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          items: string;
          meal: string;
          updated_at?: string;
          weekday: number;
        };
        Update: {
          hostel_id?: string;
          items?: string;
          meal?: string;
          updated_at?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "meal_menus_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      message_settings: {
        Row: {
          escalation_alerts: boolean;
          fee_reminders: boolean;
          hostel_id: string;
          overdue_every_days: number;
          overdue_max: number;
          owner_stay_emails: boolean;
          receipts: boolean;
          remind_days_before: number;
          stay_messages: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          escalation_alerts?: boolean;
          fee_reminders?: boolean;
          hostel_id: string;
          overdue_every_days?: number;
          overdue_max?: number;
          owner_stay_emails?: boolean;
          receipts?: boolean;
          remind_days_before?: number;
          stay_messages?: boolean;
          updated_at?: string;
        };
        Update: {
          escalation_alerts?: boolean;
          fee_reminders?: boolean;
          hostel_id?: string;
          overdue_every_days?: number;
          overdue_max?: number;
          owner_stay_emails?: boolean;
          receipts?: boolean;
          remind_days_before?: number;
          stay_messages?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_settings_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: true;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      meter_readings: {
        Row: {
          amount: number;
          closing: number;
          created_at: string;
          hostel_id: string;
          id: string;
          opening: number;
          period_month: string;
          recorded_by: string | null;
          room_id: string;
          unit_rate: number;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          closing: number;
          created_at?: string;
          hostel_id: string;
          id?: string;
          opening: number;
          period_month: string;
          recorded_by?: string | null;
          room_id: string;
          unit_rate: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          closing?: number;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          opening?: number;
          period_month?: string;
          recorded_by?: string | null;
          room_id?: string;
          unit_rate?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "meter_readings_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meter_readings_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "meter_readings_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "meter_readings_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "meter_readings_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      night_attendance: {
        Row: {
          hostel_id: string;
          marked_at: string;
          marked_by_name: string | null;
          night: string;
          resident_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          marked_at?: string;
          marked_by_name?: string | null;
          night: string;
          resident_id: string;
          status: string;
        };
        Update: {
          hostel_id?: string;
          marked_at?: string;
          marked_by_name?: string | null;
          night?: string;
          resident_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "night_attendance_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "night_attendance_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "night_attendance_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      payment_gateway_accounts: {
        Row: {
          connected_at: string;
          connected_by: string | null;
          enabled: boolean;
          hostel_id: string;
          key_id: string;
          key_secret_encrypted: string;
          provider: string;
          updated_at: string;
          webhook_secret_encrypted: string;
          webhook_token: string;
        };
        ComputedFields: never;
        Insert: {
          connected_at?: string;
          connected_by?: string | null;
          enabled?: boolean;
          hostel_id: string;
          key_id: string;
          key_secret_encrypted: string;
          provider?: string;
          updated_at?: string;
          webhook_secret_encrypted: string;
          webhook_token: string;
        };
        Update: {
          connected_at?: string;
          connected_by?: string | null;
          enabled?: boolean;
          hostel_id?: string;
          key_id?: string;
          key_secret_encrypted?: string;
          provider?: string;
          updated_at?: string;
          webhook_secret_encrypted?: string;
          webhook_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_gateway_accounts_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_gateway_accounts_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: true;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_links: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string | null;
          expires_at: string;
          gateway_link_id: string;
          gateway_payment_id: string | null;
          hostel_id: string;
          id: string;
          invoice_id: string;
          paid_at: string | null;
          resident_id: string;
          short_url: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          gateway_link_id: string;
          gateway_payment_id?: string | null;
          hostel_id: string;
          id?: string;
          invoice_id: string;
          paid_at?: string | null;
          resident_id: string;
          short_url: string;
          status?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          gateway_link_id?: string;
          gateway_payment_id?: string | null;
          hostel_id?: string;
          id?: string;
          invoice_id?: string;
          paid_at?: string | null;
          resident_id?: string;
          short_url?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_links_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_links_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payment_links_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payment_links_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payment_links_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          bounced: boolean;
          cheque_bank: string | null;
          cleared_on: string | null;
          created_at: string;
          hostel_id: string;
          id: string;
          invoice_id: string;
          mode: string;
          number: string | null;
          paid_at: string;
          recorded_by: string;
          recorded_by_name: string | null;
          reference: string | null;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          bounced?: boolean;
          cheque_bank?: string | null;
          cleared_on?: string | null;
          created_at?: string;
          hostel_id: string;
          id?: string;
          invoice_id: string;
          mode: string;
          number?: string | null;
          paid_at: string;
          recorded_by?: string;
          recorded_by_name?: string | null;
          reference?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          bounced?: boolean;
          cheque_bank?: string | null;
          cleared_on?: string | null;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          invoice_id?: string;
          mode?: string;
          number?: string | null;
          paid_at?: string;
          recorded_by?: string;
          recorded_by_name?: string | null;
          reference?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payments_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payments_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          annual_price: number;
          code: string;
          created_at: string;
          description: string | null;
          features: string[];
          id: string;
          is_active: boolean;
          is_public: boolean;
          max_beds: number | null;
          max_hostels: number | null;
          max_staff: number | null;
          minimum_beds: number;
          monthly_price: number;
          name: string;
          pricing_basis: string;
          sort_order: number;
          tiers: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          annual_price?: number;
          code: string;
          created_at?: string;
          description?: string | null;
          features?: string[];
          id?: string;
          is_active?: boolean;
          is_public?: boolean;
          max_beds?: number | null;
          max_hostels?: number | null;
          max_staff?: number | null;
          minimum_beds?: number;
          monthly_price?: number;
          name: string;
          pricing_basis: string;
          sort_order?: number;
          tiers?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          annual_price?: number;
          code?: string;
          created_at?: string;
          description?: string | null;
          features?: string[];
          id?: string;
          is_active?: boolean;
          is_public?: boolean;
          max_beds?: number | null;
          max_hostels?: number | null;
          max_staff?: number | null;
          minimum_beds?: number;
          monthly_price?: number;
          name?: string;
          pricing_basis?: string;
          sort_order?: number;
          tiers?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      platform_invoice_counters: {
        Row: {
          financial_year: string;
          last_number: number;
          series: string;
        };
        ComputedFields: never;
        Insert: {
          financial_year: string;
          last_number?: number;
          series: string;
        };
        Update: {
          financial_year?: string;
          last_number?: number;
          series?: string;
        };
        Relationships: [];
      };
      platform_invoices: {
        Row: {
          buyer: NonNullable<Json>;
          cgst: number;
          description: string;
          financial_year: string;
          gateway_payment_id: string | null;
          gateway_refund_id: string | null;
          gst_rate_bps: number;
          id: string;
          igst: number;
          issued_at: string;
          kind: string;
          number: string;
          original_invoice_id: string | null;
          owner_id: string;
          period_end: string | null;
          period_start: string | null;
          place_of_supply: string | null;
          sac_code: string;
          seller: NonNullable<Json>;
          sgst: number;
          subscription_id: string;
          taxable_value: number;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          buyer: NonNullable<Json>;
          cgst?: number;
          description: string;
          financial_year: string;
          gateway_payment_id?: string | null;
          gateway_refund_id?: string | null;
          gst_rate_bps: number;
          id?: string;
          igst?: number;
          issued_at?: string;
          kind: string;
          number: string;
          original_invoice_id?: string | null;
          owner_id: string;
          period_end?: string | null;
          period_start?: string | null;
          place_of_supply?: string | null;
          sac_code: string;
          seller: NonNullable<Json>;
          sgst?: number;
          subscription_id: string;
          taxable_value: number;
          total: number;
        };
        Update: {
          buyer?: NonNullable<Json>;
          cgst?: number;
          description?: string;
          financial_year?: string;
          gateway_payment_id?: string | null;
          gateway_refund_id?: string | null;
          gst_rate_bps?: number;
          id?: string;
          igst?: number;
          issued_at?: string;
          kind?: string;
          number?: string;
          original_invoice_id?: string | null;
          owner_id?: string;
          period_end?: string | null;
          period_start?: string | null;
          place_of_supply?: string | null;
          sac_code?: string;
          seller?: NonNullable<Json>;
          sgst?: number;
          subscription_id?: string;
          taxable_value?: number;
          total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "platform_invoices_original_invoice_id_fkey";
            columns: ["original_invoice_id"];
            isOneToOne: false;
            referencedRelation: "platform_invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          disabled_at: string | null;
          full_name: string;
          hostel_id: string | null;
          id: string;
          phone: string | null;
          role: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          disabled_at?: string | null;
          full_name: string;
          hostel_id?: string | null;
          id: string;
          phone?: string | null;
          role?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          disabled_at?: string | null;
          full_name?: string;
          hostel_id?: string | null;
          id?: string;
          phone?: string | null;
          role?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_charges: {
        Row: {
          amount: number;
          charge_date: string;
          created_at: string;
          created_by: string | null;
          description: string;
          fee_head_id: string | null;
          for_invoice_id: string | null;
          hostel_id: string;
          id: string;
          invoice_id: string | null;
          kind: string;
          meter_reading_id: string | null;
          resident_id: string;
          status: string;
          updated_at: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          charge_date: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          fee_head_id?: string | null;
          for_invoice_id?: string | null;
          hostel_id: string;
          id?: string;
          invoice_id?: string | null;
          kind?: string;
          meter_reading_id?: string | null;
          resident_id: string;
          status?: string;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          charge_date?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          fee_head_id?: string | null;
          for_invoice_id?: string | null;
          hostel_id?: string;
          id?: string;
          invoice_id?: string | null;
          kind?: string;
          meter_reading_id?: string | null;
          resident_id?: string;
          status?: string;
          updated_at?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "resident_charges_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_charges_for_invoice_fkey";
            columns: ["hostel_id", "for_invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_for_invoice_fkey";
            columns: ["hostel_id", "for_invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_head_fkey";
            columns: ["hostel_id", "fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_charges_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_meter_reading_fkey";
            columns: ["hostel_id", "meter_reading_id"];
            isOneToOne: false;
            referencedRelation: "meter_readings";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_charges_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_codes: {
        Row: {
          attempts: number;
          code_hash: string | null;
          created_at: string;
          expires_at: string;
          hostel_id: string;
          id: string;
          phone: string;
          resident_id: string | null;
          room_id: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash?: string | null;
          created_at?: string;
          expires_at: string;
          hostel_id: string;
          id?: string;
          phone: string;
          resident_id?: string | null;
          room_id: string;
          used_at?: string | null;
        };
        Update: {
          attempts?: number;
          code_hash?: string | null;
          created_at?: string;
          expires_at?: string;
          hostel_id?: string;
          id?: string;
          phone?: string;
          resident_id?: string | null;
          room_id?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "resident_codes_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_consents: {
        Row: {
          given_at: string;
          hostel_id: string;
          id: string;
          method: string;
          notice_version: string;
          recorded_by_name: string | null;
          resident_id: string;
          withdrawn_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          given_at?: string;
          hostel_id: string;
          id?: string;
          method: string;
          notice_version: string;
          recorded_by_name?: string | null;
          resident_id: string;
          withdrawn_at?: string | null;
        };
        Update: {
          given_at?: string;
          hostel_id?: string;
          id?: string;
          method?: string;
          notice_version?: string;
          recorded_by_name?: string | null;
          resident_id?: string;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "resident_consents_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_consents_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_consents_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_credit: {
        Row: {
          amount: number;
          created_at: string;
          hostel_id: string;
          id: string;
          invoice_id: string | null;
          kind: string;
          mode: string | null;
          note: string | null;
          number: string | null;
          paid_at: string;
          payment_id: string | null;
          recorded_by: string | null;
          reference: string | null;
          resident_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          hostel_id: string;
          id?: string;
          invoice_id?: string | null;
          kind: string;
          mode?: string | null;
          note?: string | null;
          number?: string | null;
          paid_at?: string;
          payment_id?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          resident_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          invoice_id?: string | null;
          kind?: string;
          mode?: string | null;
          note?: string | null;
          number?: string | null;
          paid_at?: string;
          payment_id?: string | null;
          recorded_by?: string | null;
          reference?: string | null;
          resident_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_credit_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_credit_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_credit_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_credit_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_credit_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_credit_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_fee_exemptions: {
        Row: {
          created_at: string;
          created_by: string | null;
          fee_head_id: string;
          hostel_id: string;
          resident_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          fee_head_id: string;
          hostel_id: string;
          resident_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          fee_head_id?: string;
          hostel_id?: string;
          resident_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_fee_exemptions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_fee_exemptions_head_fkey";
            columns: ["hostel_id", "fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_fee_exemptions_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_fee_exemptions_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          hostel_id: string;
          id: string;
          resident_id: string;
          revoked_at: string | null;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          hostel_id: string;
          id?: string;
          resident_id: string;
          revoked_at?: string | null;
          token: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          hostel_id?: string;
          id?: string;
          resident_id?: string;
          revoked_at?: string | null;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_links_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_links_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_links_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_links_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_message_recipients: {
        Row: {
          amount: number | null;
          due_date: string | null;
          had_page: boolean | null;
          hostel_id: string;
          in_app_at: string | null;
          left_out: string | null;
          message_id: string;
          opened_at: string | null;
          opened_by_name: string | null;
          push_state: string | null;
          resident_id: string;
          skipped_at: string | null;
          sms_key: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          due_date?: string | null;
          had_page?: boolean | null;
          hostel_id: string;
          in_app_at?: string | null;
          left_out?: string | null;
          message_id: string;
          opened_at?: string | null;
          opened_by_name?: string | null;
          push_state?: string | null;
          resident_id: string;
          skipped_at?: string | null;
          sms_key?: string | null;
        };
        Update: {
          amount?: number | null;
          due_date?: string | null;
          had_page?: boolean | null;
          hostel_id?: string;
          in_app_at?: string | null;
          left_out?: string | null;
          message_id?: string;
          opened_at?: string | null;
          opened_by_name?: string | null;
          push_state?: string | null;
          resident_id?: string;
          skipped_at?: string | null;
          sms_key?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "resident_message_recipients_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_message_recipients_message_fkey";
            columns: ["hostel_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "resident_messages";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_message_recipients_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_message_recipients_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_messages: {
        Row: {
          audience: string;
          audience_value: string | null;
          body: string;
          created_at: string;
          created_by_name: string | null;
          hostel_id: string;
          id: string;
          kind: string;
          request_id: string | null;
          sent_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          audience: string;
          audience_value?: string | null;
          body: string;
          created_at?: string;
          created_by_name?: string | null;
          hostel_id: string;
          id?: string;
          kind?: string;
          request_id?: string | null;
          sent_at?: string | null;
          title: string;
        };
        Update: {
          audience?: string;
          audience_value?: string | null;
          body?: string;
          created_at?: string;
          created_by_name?: string | null;
          hostel_id?: string;
          id?: string;
          kind?: string;
          request_id?: string | null;
          sent_at?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_messages_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_sessions: {
        Row: {
          created_at: string;
          expires_at: string;
          hostel_id: string;
          resident_id: string;
          room_id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          hostel_id: string;
          resident_id: string;
          room_id: string;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          hostel_id?: string;
          resident_id?: string;
          room_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_sessions_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_status_tokens: {
        Row: {
          created_at: string;
          expires_at: string;
          hostel_id: string;
          resident_id: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          hostel_id: string;
          resident_id: string;
          token: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          hostel_id?: string;
          resident_id?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_status_tokens_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      resident_thread_messages: {
        Row: {
          body: string;
          created_at: string;
          hostel_id: string;
          id: string;
          mass: boolean;
          photo_path: string | null;
          sender: string;
          sender_name: string | null;
          thread_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          hostel_id: string;
          id?: string;
          mass?: boolean;
          photo_path?: string | null;
          sender: string;
          sender_name?: string | null;
          thread_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          mass?: boolean;
          photo_path?: string | null;
          sender?: string;
          sender_name?: string | null;
          thread_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "resident_thread_messages_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_thread_messages_thread_fkey";
            columns: ["hostel_id", "thread_id"];
            isOneToOne: false;
            referencedRelation: "resident_threads";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_threads: {
        Row: {
          audience: string;
          created_at: string;
          hostel_id: string;
          hostel_unread: boolean;
          id: string;
          last_message_at: string;
          mass_only: boolean;
          resident_id: string;
          resident_sees_from: string;
          resident_unread: boolean;
          waiting: boolean;
        };
        ComputedFields: never;
        Insert: {
          audience: string;
          created_at?: string;
          hostel_id: string;
          hostel_unread?: boolean;
          id?: string;
          last_message_at?: string;
          mass_only?: boolean;
          resident_id: string;
          resident_sees_from?: string;
          resident_unread?: boolean;
          waiting?: boolean;
        };
        Update: {
          audience?: string;
          created_at?: string;
          hostel_id?: string;
          hostel_unread?: boolean;
          id?: string;
          last_message_at?: string;
          mass_only?: boolean;
          resident_id?: string;
          resident_sees_from?: string;
          resident_unread?: boolean;
          waiting?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "resident_threads_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_threads_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_threads_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      residents: {
        Row: {
          alt_phone: string | null;
          created_at: string;
          created_by: string | null;
          dob: string | null;
          email: string | null;
          erased_at: string | null;
          full_name: string;
          gender: string | null;
          guardian_name: string | null;
          guardian_phone: string | null;
          hostel_id: string;
          id: string;
          id_proof_hash: string | null;
          id_proof_last4: string | null;
          id_proof_path: string | null;
          id_proof_type: string | null;
          joining_date: string;
          notes: string | null;
          permanent_address: string | null;
          phone: string | null;
          status: string;
          status_changed_at: string | null;
          status_changed_by: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          alt_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          dob?: string | null;
          email?: string | null;
          erased_at?: string | null;
          full_name: string;
          gender?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          hostel_id: string;
          id?: string;
          id_proof_hash?: string | null;
          id_proof_last4?: string | null;
          id_proof_path?: string | null;
          id_proof_type?: string | null;
          joining_date: string;
          notes?: string | null;
          permanent_address?: string | null;
          phone?: string | null;
          status?: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          updated_at?: string;
        };
        Update: {
          alt_phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          dob?: string | null;
          email?: string | null;
          erased_at?: string | null;
          full_name?: string;
          gender?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          hostel_id?: string;
          id?: string;
          id_proof_hash?: string | null;
          id_proof_last4?: string | null;
          id_proof_path?: string | null;
          id_proof_type?: string | null;
          joining_date?: string;
          notes?: string | null;
          permanent_address?: string | null;
          phone?: string | null;
          status?: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "residents_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "residents_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "residents_status_changed_by_fkey";
            columns: ["status_changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      room_report_tokens: {
        Row: {
          created_at: string;
          created_by: string | null;
          hostel_id: string;
          id: string;
          revoked_at: string | null;
          room_id: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          hostel_id: string;
          id?: string;
          revoked_at?: string | null;
          room_id: string;
          token: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          hostel_id?: string;
          id?: string;
          revoked_at?: string | null;
          room_id?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_report_tokens_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_report_tokens_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_report_tokens_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "room_report_tokens_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      rooms: {
        Row: {
          capacity: number;
          created_at: string;
          floor: number;
          hostel_id: string;
          id: string;
          room_number: string;
          sharing_type: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          capacity: number;
          created_at?: string;
          floor: number;
          hostel_id: string;
          id?: string;
          room_number: string;
          sharing_type: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          capacity?: number;
          created_at?: string;
          floor?: number;
          hostel_id?: string;
          id?: string;
          room_number?: string;
          sharing_type?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "rooms_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      sms_outbox: {
        Row: {
          attempts: number;
          cancelled_at: string | null;
          created_at: string;
          dedupe_key: string | null;
          expires_at: string;
          hostel_id: string | null;
          id: string;
          invoice_id: string | null;
          kind: string;
          last_error: string | null;
          preview: string;
          provider_id: string | null;
          resident_id: string | null;
          sent_at: string | null;
          to_phone: string;
          variables: string[];
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          cancelled_at?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          expires_at?: string;
          hostel_id?: string | null;
          id?: string;
          invoice_id?: string | null;
          kind: string;
          last_error?: string | null;
          preview: string;
          provider_id?: string | null;
          resident_id?: string | null;
          sent_at?: string | null;
          to_phone: string;
          variables: string[];
        };
        Update: {
          attempts?: number;
          cancelled_at?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          expires_at?: string;
          hostel_id?: string | null;
          id?: string;
          invoice_id?: string | null;
          kind?: string;
          last_error?: string | null;
          preview?: string;
          provider_id?: string | null;
          resident_id?: string | null;
          sent_at?: string | null;
          to_phone?: string;
          variables?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "sms_outbox_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_outbox_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "sms_outbox_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "sms_outbox_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "sms_outbox_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      staff_attendance: {
        Row: {
          day: string;
          hostel_id: string;
          marked_at: string;
          marked_by_name: string;
          note: string | null;
          staff_record_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          hostel_id: string;
          marked_at?: string;
          marked_by_name: string;
          note?: string | null;
          staff_record_id: string;
          status: string;
        };
        Update: {
          day?: string;
          hostel_id?: string;
          marked_at?: string;
          marked_by_name?: string;
          note?: string | null;
          staff_record_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_attendance_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_attendance_record_fkey";
            columns: ["hostel_id", "staff_record_id"];
            isOneToOne: false;
            referencedRelation: "staff_records";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      staff_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          full_name: string;
          hostel_id: string;
          id: string;
          invited_by: string | null;
          phone: string | null;
          revoked_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          full_name: string;
          hostel_id: string;
          id?: string;
          invited_by?: string | null;
          phone?: string | null;
          revoked_at?: string | null;
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          full_name?: string;
          hostel_id?: string;
          id?: string;
          invited_by?: string | null;
          phone?: string | null;
          revoked_at?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_invitations_accepted_by_fkey";
            columns: ["accepted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_invitations_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "staff_invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_records: {
        Row: {
          created_at: string;
          full_name: string;
          hostel_id: string;
          id: string;
          job: string;
          joined_on: string;
          left_on: string | null;
          monthly_salary: number | null;
          notes: string | null;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name: string;
          hostel_id: string;
          id?: string;
          job: string;
          joined_on?: string;
          left_on?: string | null;
          monthly_salary?: number | null;
          notes?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          hostel_id?: string;
          id?: string;
          job?: string;
          joined_on?: string;
          left_on?: string | null;
          monthly_salary?: number | null;
          notes?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_records_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          details: NonNullable<Json>;
          from_plan_id: string | null;
          from_status: string | null;
          id: number;
          owner_id: string;
          reason: string | null;
          source: string;
          subscription_id: string;
          to_plan_id: string;
          to_status: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          from_plan_id?: string | null;
          from_status?: string | null;
          id?: never;
          owner_id: string;
          reason?: string | null;
          source: string;
          subscription_id: string;
          to_plan_id: string;
          to_status: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          from_plan_id?: string | null;
          from_status?: string | null;
          id?: never;
          owner_id?: string;
          reason?: string | null;
          source?: string;
          subscription_id?: string;
          to_plan_id?: string;
          to_status?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          amount: number;
          beds_at_renewal: number | null;
          billing_interval: string;
          cancel_at_period_end: boolean;
          cancel_reason: string | null;
          checkout_coupon_id: string | null;
          checkout_interval: string | null;
          checkout_plan_id: string | null;
          checkout_started_at: string | null;
          complimentary: boolean;
          coupon_cycles_left: number | null;
          coupon_id: string | null;
          created_at: string;
          current_period_end: string | null;
          current_period_start: string | null;
          gateway: string | null;
          gateway_customer_id: string | null;
          gateway_plan_id: string | null;
          gateway_subscription_id: string | null;
          id: string;
          owner_id: string;
          past_due_since: string | null;
          pending_interval: string | null;
          pending_plan_id: string | null;
          plan_id: string;
          status: string;
          trial_ends_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number;
          beds_at_renewal?: number | null;
          billing_interval?: string;
          cancel_at_period_end?: boolean;
          cancel_reason?: string | null;
          checkout_coupon_id?: string | null;
          checkout_interval?: string | null;
          checkout_plan_id?: string | null;
          checkout_started_at?: string | null;
          complimentary?: boolean;
          coupon_cycles_left?: number | null;
          coupon_id?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          gateway?: string | null;
          gateway_customer_id?: string | null;
          gateway_plan_id?: string | null;
          gateway_subscription_id?: string | null;
          id?: string;
          owner_id: string;
          past_due_since?: string | null;
          pending_interval?: string | null;
          pending_plan_id?: string | null;
          plan_id: string;
          status: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          beds_at_renewal?: number | null;
          billing_interval?: string;
          cancel_at_period_end?: boolean;
          cancel_reason?: string | null;
          checkout_coupon_id?: string | null;
          checkout_interval?: string | null;
          checkout_plan_id?: string | null;
          checkout_started_at?: string | null;
          complimentary?: boolean;
          coupon_cycles_left?: number | null;
          coupon_id?: string | null;
          created_at?: string;
          current_period_end?: string | null;
          current_period_start?: string | null;
          gateway?: string | null;
          gateway_customer_id?: string | null;
          gateway_plan_id?: string | null;
          gateway_subscription_id?: string | null;
          id?: string;
          owner_id?: string;
          past_due_since?: string | null;
          pending_interval?: string | null;
          pending_plan_id?: string | null;
          plan_id?: string;
          status?: string;
          trial_ends_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_checkout_coupon_fkey";
            columns: ["checkout_coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_checkout_plan_id_fkey";
            columns: ["checkout_plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_coupon_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_pending_plan_id_fkey";
            columns: ["pending_plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      terms_acceptances: {
        Row: {
          accepted_at: string;
          terms_version: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string;
          terms_version: string;
          user_id: string;
        };
        Update: {
          accepted_at?: string;
          terms_version?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "terms_acceptances_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      upi_account_changes: {
        Row: {
          action: string;
          changed_by_name: string | null;
          created_at: string;
          hostel_id: string;
          id: string;
          new_vpa: string;
          old_vpa: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          changed_by_name?: string | null;
          created_at?: string;
          hostel_id: string;
          id?: string;
          new_vpa: string;
          old_vpa?: string | null;
        };
        Update: {
          action?: string;
          changed_by_name?: string | null;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          new_vpa?: string;
          old_vpa?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "upi_account_changes_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      upi_accounts: {
        Row: {
          enabled: boolean;
          hostel_id: string;
          payee_name: string;
          updated_at: string;
          updated_by_name: string | null;
          vpa: string;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          hostel_id: string;
          payee_name: string;
          updated_at?: string;
          updated_by_name?: string | null;
          vpa: string;
        };
        Update: {
          enabled?: boolean;
          hostel_id?: string;
          payee_name?: string;
          updated_at?: string;
          updated_by_name?: string | null;
          vpa?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upi_accounts_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: true;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      upi_claims: {
        Row: {
          amount: number;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decided_by_name: string | null;
          hostel_id: string;
          id: string;
          paid_on: string;
          payment_id: string | null;
          proof_path: string | null;
          proof_sha256: string | null;
          reference: string | null;
          reject_reason: string | null;
          resident_id: string;
          status: string;
          vpa: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decided_by_name?: string | null;
          hostel_id: string;
          id?: string;
          paid_on: string;
          payment_id?: string | null;
          proof_path?: string | null;
          proof_sha256?: string | null;
          reference?: string | null;
          reject_reason?: string | null;
          resident_id: string;
          status?: string;
          vpa: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decided_by_name?: string | null;
          hostel_id?: string;
          id?: string;
          paid_on?: string;
          payment_id?: string | null;
          proof_path?: string | null;
          proof_sha256?: string | null;
          reference?: string | null;
          reject_reason?: string | null;
          resident_id?: string;
          status?: string;
          vpa?: string;
        };
        Relationships: [
          {
            foreignKeyName: "upi_claims_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upi_claims_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upi_claims_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upi_claims_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "pending_cheques";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "upi_claims_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "upi_claims_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      vendor_payouts: {
        Row: {
          amount: number;
          complaint_id: string;
          created_at: string;
          hostel_id: string;
          id: string;
          mode: string;
          paid_at: string;
          recorded_by: string | null;
          reference: string | null;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          complaint_id: string;
          created_at?: string;
          hostel_id: string;
          id?: string;
          mode: string;
          paid_at: string;
          recorded_by?: string | null;
          reference?: string | null;
          worker_id: string;
        };
        Update: {
          amount?: number;
          complaint_id?: string;
          created_at?: string;
          hostel_id?: string;
          id?: string;
          mode?: string;
          paid_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "vendor_payouts_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaint_list";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "vendor_payouts_complaint_fkey";
            columns: ["hostel_id", "complaint_id"];
            isOneToOne: false;
            referencedRelation: "complaints";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "vendor_payouts_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "vendor_payouts_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      visitors: {
        Row: {
          came_at: string;
          full_name: string;
          hostel_id: string;
          id: string;
          left_at: string | null;
          note: string | null;
          phone: string;
          purpose: string;
          recorded_by: string | null;
          recorded_by_name: string | null;
          resident_id: string | null;
          vehicle_number: string | null;
        };
        ComputedFields: never;
        Insert: {
          came_at?: string;
          full_name: string;
          hostel_id: string;
          id?: string;
          left_at?: string | null;
          note?: string | null;
          phone: string;
          purpose: string;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          resident_id?: string | null;
          vehicle_number?: string | null;
        };
        Update: {
          came_at?: string;
          full_name?: string;
          hostel_id?: string;
          id?: string;
          left_at?: string | null;
          note?: string | null;
          phone?: string;
          purpose?: string;
          recorded_by?: string | null;
          recorded_by_name?: string | null;
          resident_id?: string | null;
          vehicle_number?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "visitors_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitors_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitors_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "visitors_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      worker_hostels: {
        Row: {
          hostel_id: string;
          preferred_trades: string[];
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          hostel_id: string;
          preferred_trades?: string[];
          worker_id: string;
        };
        Update: {
          hostel_id?: string;
          preferred_trades?: string[];
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "worker_hostels_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "worker_hostels_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      worker_unavailability: {
        Row: {
          created_at: string;
          from_date: string;
          id: string;
          reason: string | null;
          to_date: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          from_date: string;
          id?: string;
          reason?: string | null;
          to_date: string;
          worker_id: string;
        };
        Update: {
          created_at?: string;
          from_date?: string;
          id?: string;
          reason?: string | null;
          to_date?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "worker_unavailability_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      workers: {
        Row: {
          active: boolean;
          business_name: string | null;
          call_out_charge: number | null;
          created_at: string;
          id: string;
          kind: string;
          name: string;
          notes: string | null;
          owner_id: string;
          phone: string;
          profile_id: string | null;
          trades: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_name?: string | null;
          call_out_charge?: number | null;
          created_at?: string;
          id?: string;
          kind: string;
          name: string;
          notes?: string | null;
          owner_id?: string;
          phone: string;
          profile_id?: string | null;
          trades: string[];
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          business_name?: string | null;
          call_out_charge?: number | null;
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          notes?: string | null;
          owner_id?: string;
          phone?: string;
          profile_id?: string | null;
          trades?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workers_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workers_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      bed_states: {
        Row: {
          bed_label: string | null;
          hostel_id: string | null;
          id: string | null;
          manual_status: string | null;
          room_id: string | null;
          status: string | null;
          status_changed_at: string | null;
          status_changed_by: string | null;
          status_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          bed_label?: string | null;
          hostel_id?: string | null;
          id?: string | null;
          manual_status?: string | null;
          room_id?: string | null;
          status?: never;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
        };
        Update: {
          bed_label?: string | null;
          hostel_id?: string | null;
          id?: string | null;
          manual_status?: string | null;
          room_id?: string | null;
          status?: never;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "beds_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "beds_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "beds_status_changed_by_fkey";
            columns: ["status_changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      complaint_list: {
        Row: {
          area: string | null;
          assigned_at: string | null;
          bed_id: string | null;
          bed_label: string | null;
          category_id: string | null;
          category_name: string | null;
          closed_at: string | null;
          created_at: string | null;
          description: string | null;
          escalated_at: string | null;
          floor: number | null;
          hold_reason: string | null;
          hostel_id: string | null;
          id: string | null;
          kind: string | null;
          needs_worker: boolean | null;
          number: number | null;
          payer: string | null;
          priority: string | null;
          raised_by_name: string | null;
          resident_id: string | null;
          resident_name: string | null;
          resolve_due: string | null;
          resolved_at: string | null;
          respond_due: string | null;
          responded_at: string | null;
          room_id: string | null;
          room_number: string | null;
          status: string | null;
          target_state: string | null;
          title: string | null;
          total_cost: number | null;
          trade: string | null;
          worker_id: string | null;
          worker_kind: string | null;
          worker_name: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "complaints_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "bed_states";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_bed_fkey";
            columns: ["hostel_id", "bed_id"];
            isOneToOne: false;
            referencedRelation: "beds";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_category_fkey";
            columns: ["hostel_id", "category_id"];
            isOneToOne: false;
            referencedRelation: "complaint_categories";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "complaints_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "room_inventory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_room_fkey";
            columns: ["hostel_id", "room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "complaints_worker_id_fkey";
            columns: ["worker_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id"];
          },
        ];
      };
      floor_occupancy: {
        Row: {
          floor: number | null;
          hostel_id: string | null;
          occupied_beds: number | null;
          out_of_service_beds: number | null;
          rooms: number | null;
          total_beds: number | null;
          vacant_beds: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "rooms_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      hostel_occupancy: {
        Row: {
          hostel_id: string | null;
          occupied_beds: number | null;
          out_of_service_beds: number | null;
          rooms: number | null;
          total_beds: number | null;
          vacant_beds: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "rooms_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_balances: {
        Row: {
          allocation_id: string | null;
          amount: number | null;
          balance: number | null;
          bed_label: string | null;
          created_at: string | null;
          due_date: string | null;
          due_status: string | null;
          hostel_id: string | null;
          id: string | null;
          kind: string | null;
          number: string | null;
          paid: number | null;
          pending_cheques: number | null;
          period_month: string | null;
          resident_email: string | null;
          resident_id: string | null;
          resident_name: string | null;
          resident_phone: string | null;
          room_id: string | null;
          room_number: string | null;
          room_sort: string | null;
          status: string | null;
          void_reason: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "invoices_allocation_fkey";
            columns: ["hostel_id", "allocation_id"];
            isOneToOne: false;
            referencedRelation: "allocations";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      pending_cheques: {
        Row: {
          amount: number | null;
          cheque_bank: string | null;
          cheque_number: string | null;
          hostel_id: string | null;
          id: string | null;
          invoice_id: string | null;
          invoice_number: string | null;
          number: string | null;
          paid_at: string | null;
          recorded_by_name: string | null;
          resident_id: string | null;
          resident_name: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "payments_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoice_balances";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "payments_invoice_fkey";
            columns: ["hostel_id", "invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_balances: {
        Row: {
          hostel_id: string | null;
          invoiced: number | null;
          oldest_overdue_due_date: string | null;
          open_invoices: number | null;
          outstanding: number | null;
          overdue: number | null;
          paid: number | null;
          resident_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "invoices_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "invoices_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_credit_balances: {
        Row: {
          balance: number | null;
          hostel_id: string | null;
          resident_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "resident_credit_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "resident_credit_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "resident_credit_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_deposits: {
        Row: {
          applied: number | null;
          deducted: number | null;
          due: number | null;
          held: number | null;
          hostel_id: string | null;
          outstanding: number | null;
          received: number | null;
          refunded: number | null;
          resident_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "deposit_ledger_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deposit_ledger_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "resident_directory";
            referencedColumns: ["hostel_id", "id"];
          },
          {
            foreignKeyName: "deposit_ledger_resident_fkey";
            columns: ["hostel_id", "resident_id"];
            isOneToOne: false;
            referencedRelation: "residents";
            referencedColumns: ["hostel_id", "id"];
          },
        ];
      };
      resident_directory: {
        Row: {
          bed_label: string | null;
          created_at: string | null;
          full_name: string | null;
          hostel_id: string | null;
          id: string | null;
          joining_date: string | null;
          phone: string | null;
          room_id: string | null;
          room_number: string | null;
          status: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "residents_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
      room_inventory: {
        Row: {
          available_beds: number | null;
          capacity: number | null;
          created_at: string | null;
          floor: number | null;
          hostel_id: string | null;
          id: string | null;
          occupied_beds: number | null;
          out_of_service_beds: number | null;
          room_number: string | null;
          room_sort: string | null;
          sharing_type: string | null;
          status: string | null;
          total_beds: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "rooms_hostel_id_fkey";
            columns: ["hostel_id"];
            isOneToOne: false;
            referencedRelation: "hostels";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      accept_staff_invitation: { Args: { p_token: string; p_user_id: string }; Returns: undefined };
      add_complaint_attachment: {
        Args: { p_complaint_id: string; p_kind: string; p_path: string };
        Returns: string;
      };
      admin_account: { Args: { p_account_id: string }; Returns: Json };
      admin_account_billing: { Args: { p_account_ids: string[] }; Returns: Json };
      admin_audit_search: {
        Args: {
          p_actor?: string;
          p_from?: string;
          p_hostel_id?: string;
          p_page?: number;
          p_to?: string;
        };
        Returns: Json;
      };
      admin_billing_adjust: {
        Args: {
          p_account_id: string;
          p_action: string;
          p_days?: number;
          p_interval?: string;
          p_plan_code?: string;
          p_reason: string;
          p_until?: string;
        };
        Returns: undefined;
      };
      admin_complete_closure: {
        Args: { p_reason: string; p_request_id: string };
        Returns: undefined;
      };
      admin_coupons: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_create_announcement: {
        Args: { p_ends_at: string; p_message: string; p_severity: string; p_starts_at: string };
        Returns: string;
      };
      admin_customers: { Args: { p_page?: number; p_search?: string }; Returns: Json };
      admin_data_requests: { Args: { p_page?: number }; Returns: Json };
      admin_end_announcement: { Args: { p_announcement_id: string }; Returns: undefined };
      admin_hostels: {
        Args: { p_page?: number; p_search?: string; p_status?: string };
        Returns: Json;
      };
      admin_platform_metrics: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_revenue_metrics: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_save_billing_settings: { Args: { p_settings: Json }; Returns: undefined };
      admin_save_coupon: { Args: { p_coupon: Json }; Returns: string };
      admin_save_plan: { Args: { p_plan: Json }; Returns: string };
      admin_set_hostel_status: {
        Args: { p_hostel_id: string; p_reason: string; p_status: string };
        Returns: undefined;
      };
      admin_support_action: {
        Args: { p_account_id: string; p_action: string; p_reason: string };
        Returns: string;
      };
      admin_view_hostel: { Args: { p_hostel_id: string; p_reason: string }; Returns: Json };
      allocate_bed: {
        Args: {
          p_bed_id: string;
          p_rent_override?: number;
          p_resident_id: string;
          p_start_date: string;
        };
        Returns: string;
      };
      apply_late_fees: { Args: { p_hostel_id: string }; Returns: number };
      assign_complaint: {
        Args: { p_complaint_id: string; p_worker_id?: string };
        Returns: undefined;
      };
      bill_pending_charges: { Args: { p_resident_id: string }; Returns: string };
      billed_months: { Args: { p_hostel_id: string }; Returns: string[] };
      billing_apply_gateway_event: {
        Args: { p_data: Json; p_event_id: string; p_event_type: string; p_kind: string };
        Returns: string;
      };
      billing_apply_plan_change: {
        Args: {
          p_effect: string;
          p_gateway_plan_id: string;
          p_interval: string;
          p_owner_id: string;
          p_plan_id: string;
        };
        Returns: undefined;
      };
      billing_attach_checkout: {
        Args: {
          p_gateway_customer_id: string;
          p_gateway_plan_id: string;
          p_gateway_subscription_id: string;
          p_subscription_id: string;
        };
        Returns: undefined;
      };
      billing_cancel_target: { Args: Record<PropertyKey, never>; Returns: string };
      billing_mark_cancel: { Args: { p_owner_id: string; p_reason: string }; Returns: undefined };
      billing_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      billing_prepare_checkout: {
        Args: { p_coupon_code?: string; p_interval: string; p_plan_code: string };
        Returns: Json;
      };
      billing_quote_change: { Args: { p_interval: string; p_plan_code: string }; Returns: Json };
      billing_record_gateway_plan: {
        Args: {
          p_amount: number;
          p_gateway_plan_id: string;
          p_interval: string;
          p_plan_id: string;
        };
        Returns: undefined;
      };
      billing_renewal_target: { Args: { p_gateway_subscription_id: string }; Returns: Json };
      billing_set_gateway_plan: {
        Args: { p_gateway_plan_id: string; p_subscription_id: string };
        Returns: undefined;
      };
      bounce_cheque: {
        Args: { p_charge?: number; p_payment_id: string; p_reason: string };
        Returns: string;
      };
      branch_report: {
        Args: { p_from: string; p_to: string };
        Returns: {
          billed: number;
          collected: number;
          hostel_id: string;
          hostel_name: string;
          occupied_beds: number;
          open_complaints: number;
          outstanding: number;
          overdue: number;
          overdue_complaints: number;
          spent: number;
          total_beds: number;
          vacant_beds: number;
        }[];
      };
      cancel_account_closure: { Args: Record<PropertyKey, never>; Returns: undefined };
      cancel_leaving: { Args: { p_resident_id: string }; Returns: undefined };
      collect_gateway_event: {
        Args: {
          p_data: Json;
          p_event_id: string;
          p_event_type: string;
          p_hostel_id: string;
          p_kind: string;
        };
        Returns: string;
      };
      collections_csv: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: string;
      };
      collections_report: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: Json;
      };
      comment_complaint: { Args: { p_complaint_id: string; p_note: string }; Returns: undefined };
      complaints_csv: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: string;
      };
      complaints_report: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: Json;
      };
      confirm_leaving: { Args: { p_notice_id: string }; Returns: string };
      confirm_upi_claim: {
        Args: { p_amount: number; p_claim_id: string; p_paid_on: string; p_reference?: string };
        Returns: Json;
      };
      create_due_maintenance: { Args: { p_hostel_id: string }; Returns: number };
      create_job_link: { Args: { p_complaint_id: string }; Returns: string };
      create_resident_account: { Args: { p_name: string; p_resident_id: string }; Returns: string };
      create_resident_message: {
        Args: {
          p_audience: string;
          p_body: string;
          p_hostel_id: string;
          p_title: string;
          p_value?: string;
        };
        Returns: string;
      };
      create_rooms_bulk: {
        Args: {
          p_capacity: number;
          p_floor: number;
          p_from: number;
          p_hostel_id: string;
          p_sharing_type: string;
          p_to: number;
        };
        Returns: {
          beds_created: number;
          rooms_created: number;
        }[];
      };
      dashboard_money: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: {
          billed: number;
          collected: number;
          deposits_held: number;
          invoices: number;
          outstanding: number;
          overdue: number;
          overdue_residents: number;
          payments: number;
        }[];
      };
      deduct_deposit: {
        Args: { p_amount: number; p_reason: string; p_resident_id: string };
        Returns: string;
      };
      dues_ageing: { Args: { p_hostel_id: string }; Returns: Json };
      erase_resident: {
        Args: { p_complaint_ids?: string[]; p_reason: string; p_resident_id: string };
        Returns: string;
      };
      expense_report: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: {
          amount: number;
          category: string;
          entries: number;
        }[];
      };
      expenses_csv: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: string;
      };
      export_hostel_data: { Args: { p_hostel_id: string }; Returns: Json };
      fee_register_csv: { Args: { p_hostel_id: string; p_month: string }; Returns: string };
      fee_status_totals: {
        Args: { p_hostel_id: string; p_period_month?: string; p_room_id?: string };
        Returns: {
          amount: number;
          balance: number;
          due_status: string;
          invoices: number;
          paid: number;
        }[];
      };
      finish_thread: { Args: { p_thread_id: string }; Returns: undefined };
      gateway_account_for_webhook: { Args: { p_token: string }; Returns: Json };
      gateway_keys: { Args: { p_hostel_id: string }; Returns: Json };
      gateway_reconciliation: {
        Args: { p_from: string; p_hostel_id: string; p_to: string };
        Returns: Json;
      };
      generate_invoices: {
        Args: { p_due_day?: number; p_hostel_id: string; p_period_month: string };
        Returns: Json;
      };
      gst_register_csv: { Args: { p_hostel_id: string; p_month: string }; Returns: string };
      hostel_account_state: { Args: { p_hostel_id: string }; Returns: Json };
      import_residents: { Args: { p_hostel_id: string; p_rows: Json }; Returns: Json };
      import_rooms: { Args: { p_hostel_id: string; p_rows: Json }; Returns: number };
      invite_staff: {
        Args: { p_email: string; p_full_name: string; p_hostel_id: string; p_phone?: string };
        Returns: string;
      };
      job_act: {
        Args: { p_action: string; p_charge?: number; p_note?: string; p_token: string };
        Returns: string;
      };
      job_add_attachment: { Args: { p_path: string; p_token: string }; Returns: string };
      job_view: { Args: { p_token: string }; Returns: Json };
      mark_meal: {
        Args: { p_ate: string[]; p_day: string; p_hostel_id: string; p_meal: string };
        Returns: number;
      };
      mark_message_recipient: {
        Args: { p_message_id: string; p_resident_id: string; p_state: string };
        Returns: undefined;
      };
      mark_night: {
        Args: { p_hostel_id: string; p_marks: Json; p_night: string };
        Returns: number;
      };
      mark_staff_attendance: {
        Args: { p_day: string; p_hostel_id: string; p_marks: Json };
        Returns: number;
      };
      mark_thread_read: { Args: { p_thread_id: string }; Returns: undefined };
      mass_message_people: {
        Args: { p_hostel_id: string };
        Returns: {
          fee_amount: number;
          fee_due: string;
          fee_group: string;
          fee_late: boolean;
          floor: number;
          full_name: string;
          has_page: boolean;
          has_phone: boolean;
          owed: number;
          reminded_at: string;
          resident_id: string;
          room_id: string;
          room_number: string;
          waiting: number;
        }[];
      };
      mass_message_push_done: {
        Args: { p_message_id: string; p_reached: string[] };
        Returns: undefined;
      };
      mass_message_push_start: {
        Args: { p_message_id: string };
        Returns: {
          auth: string;
          endpoint: string;
          hostel_name: string;
          id: string;
          language: string;
          p256dh: string;
          resident_id: string;
          token: string;
        }[];
      };
      meal_counts: {
        Args: { p_day: string; p_hostel_id: string };
        Returns: {
          ate: number;
          expected: number;
          items: string;
          meal: string;
          missed: number;
          skipping: number;
        }[];
      };
      meal_sheet: {
        Args: { p_day: string; p_hostel_id: string; p_meal: string };
        Returns: {
          bed_label: string;
          full_name: string;
          resident_id: string;
          room_number: string;
          status: string;
        }[];
      };
      message_audience: {
        Args: { p_audience?: string; p_hostel_id: string; p_value?: string };
        Returns: {
          floor: number;
          full_name: string;
          has_phone: boolean;
          overdue: boolean;
          owed: number;
          resident_id: string;
          room_id: string;
          room_number: string;
        }[];
      };
      message_photo: { Args: { p_message_id: string; p_path: string }; Returns: undefined };
      message_resident: {
        Args: { p_audience: string; p_body: string; p_resident_id: string };
        Returns: Json;
      };
      missing_meter_readings: {
        Args: { p_hostel_id: string; p_period_month: string };
        Returns: {
          room_id: string;
          room_number: string;
        }[];
      };
      night_sheet: {
        Args: { p_hostel_id: string; p_night: string };
        Returns: {
          bed_label: string;
          full_name: string;
          resident_id: string;
          room_number: string;
          status: string;
        }[];
      };
      occupancy_trend: {
        Args: { p_from: string; p_granularity?: string; p_hostel_id: string; p_to: string };
        Returns: {
          bucket: string;
          days: number;
          occupancy_percent: number;
          occupied_beds: number;
          total_beds: number;
        }[];
      };
      prepare_payment_link: { Args: { p_invoice_id: string }; Returns: Json };
      push_forget: { Args: { p_ids: string[] }; Returns: undefined };
      push_is_on: { Args: { p_endpoint: string }; Returns: boolean };
      push_members: {
        Args: { p_hostel_id: string; p_owner_only: boolean };
        Returns: {
          auth: string;
          endpoint: string;
          hostel_name: string;
          id: string;
          language: string;
          p256dh: string;
          token: string;
        }[];
      };
      push_off: { Args: { p_endpoint: string }; Returns: undefined };
      push_on: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string };
        Returns: undefined;
      };
      push_rent_reminders: {
        Args: { p_now?: string };
        Returns: {
          auth: string;
          due_in: number;
          endpoint: string;
          hostel_name: string;
          id: string;
          language: string;
          p256dh: string;
          token: string;
        }[];
      };
      push_residents: {
        Args: { p_hostel_id: string; p_resident_id?: string };
        Returns: {
          auth: string;
          endpoint: string;
          hostel_name: string;
          id: string;
          language: string;
          p256dh: string;
          token: string;
        }[];
      };
      raise_complaint: {
        Args: {
          p_area?: string;
          p_bed_id?: string;
          p_bed_maintenance?: boolean;
          p_category_id: string;
          p_description?: string;
          p_hostel_id: string;
          p_priority?: string;
          p_resident_id?: string;
          p_room_id?: string;
          p_title: string;
        };
        Returns: string;
      };
      record_advance: {
        Args: {
          p_amount: number;
          p_mode: string;
          p_paid_at: string;
          p_reference?: string;
          p_resident_id: string;
        };
        Returns: string;
      };
      record_cheque: {
        Args: {
          p_amount: number;
          p_bank: string;
          p_cheque_number: string;
          p_invoice_id: string;
          p_paid_at: string;
        };
        Returns: string;
      };
      record_consent: {
        Args: { p_given: boolean; p_resident_id: string; p_version: string };
        Returns: undefined;
      };
      record_deposit: {
        Args: {
          p_amount: number;
          p_mode: string;
          p_paid_at: string;
          p_reference?: string;
          p_resident_id: string;
        };
        Returns: string;
      };
      record_meter_reading: {
        Args: { p_closing: number; p_opening: number; p_period_month: string; p_room_id: string };
        Returns: Json;
      };
      record_payment: {
        Args: {
          p_amount: number;
          p_invoice_id: string;
          p_mode: string;
          p_paid_at: string;
          p_reference?: string;
        };
        Returns: Json;
      };
      record_payment_link: {
        Args: {
          p_amount: number;
          p_expires_at: string;
          p_gateway_link_id: string;
          p_invoice_id: string;
          p_short_url: string;
        };
        Returns: string;
      };
      record_vendor_payout: {
        Args: {
          p_amount: number;
          p_complaint_id: string;
          p_mode: string;
          p_paid_at: string;
          p_reference?: string;
        };
        Returns: string;
      };
      refund_credit: {
        Args: { p_amount: number; p_mode: string; p_reference?: string; p_resident_id: string };
        Returns: string;
      };
      refund_deposit: {
        Args: { p_amount: number; p_mode: string; p_reference?: string; p_resident_id: string };
        Returns: string;
      };
      reject_upi_claim: { Args: { p_claim_id: string; p_reason: string }; Returns: undefined };
      request_account_closure: { Args: { p_reason?: string }; Returns: string };
      reset_resident_pin: { Args: { p_resident_id: string }; Returns: undefined };
      resident_account: { Args: { p_resident_id: string }; Returns: Json };
      resident_account_setup_link: { Args: { p_resident_id: string }; Returns: string };
      resident_add_attachment: {
        Args: { p_complaint_id: string; p_path: string; p_session: string };
        Returns: string;
      };
      resident_finish_setup: { Args: { p_password: string; p_setup: string }; Returns: string };
      resident_form: { Args: { p_session: string }; Returns: Json };
      resident_home: { Args: { p_token: string }; Returns: Json };
      resident_home_account: { Args: { p_session: string; p_token: string }; Returns: Json };
      resident_home_attach: {
        Args: { p_complaint_id: string; p_path: string; p_token: string };
        Returns: string;
      };
      resident_home_claim: {
        Args: { p_amount: number; p_paid_on: string; p_reference?: string; p_token: string };
        Returns: Json;
      };
      resident_home_claim_proof: {
        Args: { p_claim_id: string; p_path: string; p_sha256: string; p_token: string };
        Returns: undefined;
      };
      resident_home_complain: {
        Args: { p_category_id: string; p_description: string; p_token: string };
        Returns: Json;
      };
      resident_home_consent: { Args: { p_token: string; p_version: string }; Returns: undefined };
      resident_home_enter_pin: { Args: { p_pin: string; p_token: string }; Returns: Json };
      resident_home_leave: {
        Args: { p_leave_on: string; p_note: string; p_token: string };
        Returns: string;
      };
      resident_home_meal: {
        Args: { p_day: string; p_meal: string; p_skip: boolean; p_token: string };
        Returns: undefined;
      };
      resident_home_message_photo: {
        Args: { p_message_id: string; p_path: string; p_token: string };
        Returns: undefined;
      };
      resident_home_password: {
        Args: { p_current: string; p_password: string; p_session: string; p_token: string };
        Returns: Json;
      };
      resident_home_push_is_on: { Args: { p_endpoint: string; p_token: string }; Returns: boolean };
      resident_home_push_off: { Args: { p_endpoint: string; p_token: string }; Returns: undefined };
      resident_home_push_on: {
        Args: {
          p_auth: string;
          p_endpoint: string;
          p_language: string;
          p_p256dh: string;
          p_token: string;
        };
        Returns: undefined;
      };
      resident_home_receipts: { Args: { p_token: string }; Returns: Json };
      resident_home_respond: {
        Args: {
          p_comment: string;
          p_complaint_id: string;
          p_fixed: boolean;
          p_rating: number;
          p_token: string;
        };
        Returns: undefined;
      };
      resident_home_send: {
        Args: { p_audience: string; p_body: string; p_session: string; p_token: string };
        Returns: Json;
      };
      resident_home_set_pin: { Args: { p_pin: string; p_token: string }; Returns: string };
      resident_home_stay: { Args: { p_token: string }; Returns: undefined };
      resident_home_thread: {
        Args: { p_audience: string; p_session: string; p_token: string };
        Returns: Json;
      };
      resident_home_withdraw_consent: { Args: { p_token: string }; Returns: undefined };
      resident_link: { Args: { p_regenerate?: boolean; p_resident_id: string }; Returns: string };
      resident_message_list: {
        Args: { p_hostel_id: string };
        Returns: {
          audience: string;
          created_at: string;
          created_by_name: string;
          id: string;
          kind: string;
          on_page: number;
          opened: number;
          people: number;
          sent_at: string;
          title: string;
        }[];
      };
      resident_message_sheet: {
        Args: { p_message_id: string };
        Returns: {
          amount: number;
          fee_amount: number;
          fee_due: string;
          fee_group: string;
          full_name: string;
          had_page: boolean;
          here: boolean;
          in_app_at: string;
          left_out: string;
          link_token: string;
          opened_at: string;
          opened_by_name: string;
          owed: number;
          phone: string;
          push_state: string;
          resident_id: string;
          room_number: string;
          skipped_at: string;
          sms_attempts: number;
          sms_cancelled_at: string;
          sms_expires_at: string;
          sms_sent_at: string;
          waiting: number;
        }[];
      };
      resident_pin_is_set: { Args: { p_resident_id: string }; Returns: boolean };
      resident_raise_complaint: {
        Args: { p_category_id: string; p_description: string; p_session: string };
        Returns: Json;
      };
      resident_request_code: { Args: { p_phone: string; p_token: string }; Returns: Json };
      resident_respond: {
        Args: {
          p_comment: string;
          p_complaint_id: string;
          p_fixed: boolean;
          p_rating: number;
          p_token: string;
        };
        Returns: undefined;
      };
      resident_room: { Args: { p_token: string }; Returns: Json };
      resident_setup: { Args: { p_setup: string }; Returns: Json };
      resident_sign_in: {
        Args: { p_address_hash: string; p_password: string; p_username: string };
        Returns: Json;
      };
      resident_sign_out: { Args: { p_session: string }; Returns: undefined };
      resident_status: { Args: { p_token: string }; Returns: Json };
      resident_verify_code: {
        Args: { p_code: string; p_phone: string; p_token: string };
        Returns: string;
      };
      retry_message: { Args: { p_id: string }; Returns: undefined };
      revoke_staff_invitation: { Args: { p_id: string }; Returns: undefined };
      room_report_token: { Args: { p_regenerate?: boolean; p_room_id: string }; Returns: string };
      route_complaint: { Args: { p_complaint_id: string }; Returns: string };
      save_meal_menu: { Args: { p_hostel_id: string; p_items: Json }; Returns: undefined };
      send_mass_message: {
        Args: {
          p_again?: string[];
          p_audience: string;
          p_body: string;
          p_hostel_id: string;
          p_kind: string;
          p_repeat?: boolean;
          p_request_id: string;
          p_resident_ids: string[];
          p_sms?: boolean;
          p_title: string;
          p_value?: string;
        };
        Returns: string;
      };
      set_complaint_costs: {
        Args: {
          p_complaint_id: string;
          p_labour: number;
          p_material: number;
          p_payer: string;
          p_resident_id?: string;
          p_vendor_charge: number;
        };
        Returns: undefined;
      };
      set_complaint_status: {
        Args: { p_complaint_id: string; p_note?: string; p_status: string };
        Returns: undefined;
      };
      set_fee_head_rate: {
        Args: {
          p_amount: number;
          p_effective_from: string;
          p_fee_head_id: string;
          p_sharing_type?: string;
        };
        Returns: string;
      };
      set_fee_structure: {
        Args: {
          p_effective_from: string;
          p_hostel_id: string;
          p_monthly_amount: number;
          p_sharing_type: string;
        };
        Returns: string;
      };
      set_leaving: { Args: { p_leave_on: string; p_resident_id: string }; Returns: undefined };
      set_staff_access: {
        Args: { p_active: boolean; p_hostel_id?: string; p_profile_id: string };
        Returns: undefined;
      };
      set_upi_account: {
        Args: { p_enabled: boolean; p_hostel_id: string; p_payee_name: string; p_vpa: string };
        Returns: undefined;
      };
      settle_resident: {
        Args: {
          p_deductions?: Json;
          p_refund_mode?: string;
          p_refund_reference?: string;
          p_resident_id: string;
          p_use_deposit?: boolean;
        };
        Returns: Json;
      };
      settlement_preview: { Args: { p_resident_id: string }; Returns: Json };
      staff_attendance_month: {
        Args: { p_hostel_id: string; p_month: string };
        Returns: {
          full_name: string;
          job: string;
          joined_on: string;
          left_on: string;
          marks: Json;
          staff_record_id: string;
        }[];
      };
      staff_attendance_sheet: {
        Args: { p_day: string; p_hostel_id: string };
        Returns: {
          full_name: string;
          job: string;
          marked_at: string;
          marked_by_name: string;
          note: string;
          staff_record_id: string;
          status: string;
        }[];
      };
      staff_invitation: { Args: { p_token: string }; Returns: Json };
      transfer_allocation: {
        Args: {
          p_allocation_id: string;
          p_move_date: string;
          p_new_bed_id: string;
          p_rent_override?: number;
        };
        Returns: string;
      };
      turn_resident_account: { Args: { p_on: boolean; p_resident_id: string }; Returns: undefined };
      unbilled_resident_ids: {
        Args: { p_hostel_id: string; p_period_month: string; p_resident_ids?: string[] };
        Returns: {
          resident_id: string;
        }[];
      };
      unbilled_residents: {
        Args: { p_hostel_id: string; p_period_month: string };
        Returns: number;
      };
      update_complaint: {
        Args: { p_complaint_id: string; p_priority: string; p_share_resident_phone: boolean };
        Returns: undefined;
      };
      update_resident_username: {
        Args: { p_name: string; p_resident_id: string };
        Returns: string;
      };
      vacate_allocation: {
        Args: {
          p_allocation_id: string;
          p_mark_vacated?: boolean;
          p_move_out_date: string;
          p_reason: string;
        };
        Returns: undefined;
      };
      void_meter_reading: { Args: { p_reading_id: string; p_reason: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
