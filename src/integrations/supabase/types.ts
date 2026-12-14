export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          account_number: string | null
          active: boolean
          bank_name: string | null
          code: string | null
          created_at: string
          id: string
          ifsc: string | null
          is_system: boolean
          kind: Database["public"]["Enums"]["account_kind"]
          name: string
          opening_balance: number
        }
        ComputedFields: never
        Insert: {
          account_number?: string | null
          active?: boolean
          bank_name?: string | null
          code?: string | null
          created_at?: string
          id?: string
          ifsc?: string | null
          is_system?: boolean
          kind: Database["public"]["Enums"]["account_kind"]
          name: string
          opening_balance?: number
        }
        Update: {
          account_number?: string | null
          active?: boolean
          bank_name?: string | null
          code?: string | null
          created_at?: string
          id?: string
          ifsc?: string | null
          is_system?: boolean
          kind?: Database["public"]["Enums"]["account_kind"]
          name?: string
          opening_balance?: number
        }
        Relationships: []
      }
      adjustments: {
        Row: {
          adj_date: string
          adj_no: string | null
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_ref: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          description: string
          id: string
          is_sample: boolean
          party_id: string
          status: string
          treatment: string
        }
        ComputedFields: never
        Insert: {
          adj_date?: string
          adj_no?: string | null
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description: string
          id?: string
          is_sample?: boolean
          party_id: string
          status?: string
          treatment: string
        }
        Update: {
          adj_date?: string
          adj_no?: string | null
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string
          id?: string
          is_sample?: boolean
          party_id?: string
          status?: string
          treatment?: string
        }
        Relationships: [
          {
            foreignKeyName: "adjustments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      commodities: {
        Row: {
          active: boolean
          created_at: string
          hsn_code: string | null
          id: string
          name: string
          quantity_unit: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          hsn_code?: string | null
          id?: string
          name: string
          quantity_unit?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          hsn_code?: string | null
          id?: string
          name?: string
          quantity_unit?: string
        }
        Relationships: []
      }
      commodity_parameters: {
        Row: {
          active: boolean
          commodity_id: string
          created_at: string
          id: string
          name: string
          required: boolean
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          commodity_id: string
          created_at?: string
          id?: string
          name: string
          required?: boolean
          unit?: string | null
        }
        Update: {
          active?: boolean
          commodity_id?: string
          created_at?: string
          id?: string
          name?: string
          required?: boolean
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commodity_parameters_commodity_id_fkey"
            columns: ["commodity_id"]
            isOneToOne: false
            referencedRelation: "commodities"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_expenses: {
        Row: {
          amount: number
          category_id: string
          created_at: string
          deal_id: string
          description: string | null
          expense_date: string
          gst_applicable: boolean
          gst_pct: number
          gst_type: Database["public"]["Enums"]["gst_type"]
          id: string
          invoice_date: string | null
          invoice_no: string | null
          paid_by: string
          payee_party_id: string | null
          payer: string
          side: Database["public"]["Enums"]["expense_side"]
          tax_inclusive: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id: string
          created_at?: string
          deal_id: string
          description?: string | null
          expense_date?: string
          gst_applicable?: boolean
          gst_pct?: number
          gst_type?: Database["public"]["Enums"]["gst_type"]
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          paid_by?: string
          payee_party_id?: string | null
          payer?: string
          side?: Database["public"]["Enums"]["expense_side"]
          tax_inclusive?: boolean
          updated_at?: string
        }
        Update: {
          amount?: number
          category_id?: string
          created_at?: string
          deal_id?: string
          description?: string | null
          expense_date?: string
          gst_applicable?: boolean
          gst_pct?: number
          gst_type?: Database["public"]["Enums"]["gst_type"]
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          paid_by?: string
          payee_party_id?: string | null
          payer?: string
          side?: Database["public"]["Enums"]["expense_side"]
          tax_inclusive?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_payee_party_id_fkey"
            columns: ["payee_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_payee_party_id_fkey"
            columns: ["payee_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_parameters: {
        Row: {
          actual_value: string | null
          agreed_value: string | null
          deal_id: string
          id: string
          parameter_id: string
          side: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_value?: string | null
          agreed_value?: string | null
          deal_id: string
          id?: string
          parameter_id: string
          side: string
          updated_at?: string
        }
        Update: {
          actual_value?: string | null
          agreed_value?: string | null
          deal_id?: string
          id?: string
          parameter_id?: string
          side?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_parameters_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_parameters_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_parameters_parameter_id_fkey"
            columns: ["parameter_id"]
            isOneToOne: false
            referencedRelation: "commodity_parameters"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_trucks: {
        Row: {
          buyer_net_kg: number | null
          buyer_quantity: number | null
          created_at: string
          deal_id: string
          delivery_date: string | null
          driver_mobile: string | null
          driver_name: string | null
          freight_amount: number
          freight_qty_kg: number | null
          freight_rate: number | null
          freight_rate_unit: Database["public"]["Enums"]["rate_unit"]
          id: string
          loading_date: string | null
          lr_no: string | null
          paid_by: string
          payer: string
          remarks: string | null
          status: Database["public"]["Enums"]["truck_status"]
          supplier_net_kg: number
          supplier_quantity: number | null
          transporter_id: string | null
          updated_at: string
          vehicle_no: string
        }
        ComputedFields: never
        Insert: {
          buyer_net_kg?: number | null
          buyer_quantity?: number | null
          created_at?: string
          deal_id: string
          delivery_date?: string | null
          driver_mobile?: string | null
          driver_name?: string | null
          freight_amount?: number
          freight_qty_kg?: number | null
          freight_rate?: number | null
          freight_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          id?: string
          loading_date?: string | null
          lr_no?: string | null
          paid_by?: string
          payer?: string
          remarks?: string | null
          status?: Database["public"]["Enums"]["truck_status"]
          supplier_net_kg?: number
          supplier_quantity?: number | null
          transporter_id?: string | null
          updated_at?: string
          vehicle_no: string
        }
        Update: {
          buyer_net_kg?: number | null
          buyer_quantity?: number | null
          created_at?: string
          deal_id?: string
          delivery_date?: string | null
          driver_mobile?: string | null
          driver_name?: string | null
          freight_amount?: number
          freight_qty_kg?: number | null
          freight_rate?: number | null
          freight_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          id?: string
          loading_date?: string | null
          lr_no?: string | null
          paid_by?: string
          payer?: string
          remarks?: string | null
          status?: Database["public"]["Enums"]["truck_status"]
          supplier_net_kg?: number
          supplier_quantity?: number | null
          transporter_id?: string | null
          updated_at?: string
          vehicle_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_trucks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_transporter_id_fkey"
            columns: ["transporter_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_transporter_id_fkey"
            columns: ["transporter_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          buyer_id: string
          buyer_payment_terms: string | null
          commodity_id: string
          created_at: string
          created_by: string | null
          deal_date: string
          deal_no: string | null
          delivery_date: string | null
          delivery_location: string | null
          expected_delivery_date: string | null
          expected_qty_kg: number | null
          expected_quantity: number | null
          id: string
          is_finalized: boolean
          is_sample: boolean
          loading_location: string | null
          p_gst_applicable: boolean
          p_gst_pct: number
          p_gst_type: Database["public"]["Enums"]["gst_type"]
          p_hsn: string | null
          p_invoice_date: string | null
          p_invoice_no: string | null
          p_tax_inclusive: boolean
          purchase_date: string | null
          purchase_rate: number
          purchase_rate_unit: Database["public"]["Enums"]["rate_unit"]
          quantity_unit: string
          remarks: string | null
          s_gst_applicable: boolean
          s_gst_pct: number
          s_gst_type: Database["public"]["Enums"]["gst_type"]
          s_hsn: string | null
          s_invoice_date: string | null
          s_invoice_no: string | null
          s_tax_inclusive: boolean
          selling_rate: number
          selling_rate_unit: Database["public"]["Enums"]["rate_unit"]
          status: Database["public"]["Enums"]["deal_status"]
          supplier_id: string
          supplier_payment_terms: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          buyer_payment_terms?: string | null
          commodity_id: string
          created_at?: string
          created_by?: string | null
          deal_date?: string
          deal_no?: string | null
          delivery_date?: string | null
          delivery_location?: string | null
          expected_delivery_date?: string | null
          expected_qty_kg?: number | null
          expected_quantity?: number | null
          id?: string
          is_finalized?: boolean
          is_sample?: boolean
          loading_location?: string | null
          p_gst_applicable?: boolean
          p_gst_pct?: number
          p_gst_type?: Database["public"]["Enums"]["gst_type"]
          p_hsn?: string | null
          p_invoice_date?: string | null
          p_invoice_no?: string | null
          p_tax_inclusive?: boolean
          purchase_date?: string | null
          purchase_rate: number
          purchase_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          quantity_unit?: string
          remarks?: string | null
          s_gst_applicable?: boolean
          s_gst_pct?: number
          s_gst_type?: Database["public"]["Enums"]["gst_type"]
          s_hsn?: string | null
          s_invoice_date?: string | null
          s_invoice_no?: string | null
          s_tax_inclusive?: boolean
          selling_rate: number
          selling_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          status?: Database["public"]["Enums"]["deal_status"]
          supplier_id: string
          supplier_payment_terms?: string | null
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          buyer_payment_terms?: string | null
          commodity_id?: string
          created_at?: string
          created_by?: string | null
          deal_date?: string
          deal_no?: string | null
          delivery_date?: string | null
          delivery_location?: string | null
          expected_delivery_date?: string | null
          expected_qty_kg?: number | null
          expected_quantity?: number | null
          id?: string
          is_finalized?: boolean
          is_sample?: boolean
          loading_location?: string | null
          p_gst_applicable?: boolean
          p_gst_pct?: number
          p_gst_type?: Database["public"]["Enums"]["gst_type"]
          p_hsn?: string | null
          p_invoice_date?: string | null
          p_invoice_no?: string | null
          p_tax_inclusive?: boolean
          purchase_date?: string | null
          purchase_rate?: number
          purchase_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          quantity_unit?: string
          remarks?: string | null
          s_gst_applicable?: boolean
          s_gst_pct?: number
          s_gst_type?: Database["public"]["Enums"]["gst_type"]
          s_hsn?: string | null
          s_invoice_date?: string | null
          s_invoice_no?: string | null
          s_tax_inclusive?: boolean
          selling_rate?: number
          selling_rate_unit?: Database["public"]["Enums"]["rate_unit"]
          status?: Database["public"]["Enums"]["deal_status"]
          supplier_id?: string
          supplier_payment_terms?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_commodity_id_fkey"
            columns: ["commodity_id"]
            isOneToOne: false
            referencedRelation: "commodities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          created_at: string
          deal_id: string | null
          doc_type: string
          expense_id: string | null
          file_name: string
          file_path: string
          id: string
          party_id: string | null
          payment_id: string | null
          truck_id: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id?: string | null
          doc_type: string
          expense_id?: string | null
          file_name: string
          file_path: string
          id?: string
          party_id?: string | null
          payment_id?: string | null
          truck_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          doc_type?: string
          expense_id?: string | null
          file_name?: string
          file_path?: string
          id?: string
          party_id?: string | null
          payment_id?: string | null
          truck_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "deal_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expense_report"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_truck_id_fkey"
            columns: ["truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_truck_id_fkey"
            columns: ["truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_system: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_system?: boolean
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_system?: boolean
          name?: string
        }
        Relationships: []
      }
      journal_entries: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          deal_id: string | null
          description: string | null
          entry_date: string
          entry_no: string | null
          id: string
          is_reversal: boolean
          payment_id: string | null
          reversed_by_id: string | null
          reverses_id: string | null
          source_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          entry_date: string
          entry_no?: string | null
          id?: string
          is_reversal?: boolean
          payment_id?: string | null
          reversed_by_id?: string | null
          reverses_id?: string | null
          source_id: string
          source_type: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          entry_date?: string
          entry_no?: string | null
          id?: string
          is_reversal?: boolean
          payment_id?: string | null
          reversed_by_id?: string | null
          reverses_id?: string | null
          source_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reversed_by_id_fkey"
            columns: ["reversed_by_id"]
            isOneToOne: false
            referencedRelation: "account_transactions"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "journal_entries_reversed_by_id_fkey"
            columns: ["reversed_by_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reversed_by_id_fkey"
            columns: ["reversed_by_id"]
            isOneToOne: false
            referencedRelation: "tally_voucher_queue"
            referencedColumns: ["crm_txn_id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "account_transactions"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "tally_voucher_queue"
            referencedColumns: ["crm_txn_id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          credit: number
          debit: number
          entry_id: string
          id: string
          memo: string | null
          party_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          credit?: number
          debit?: number
          entry_id: string
          id?: string
          memo?: string | null
          party_id?: string | null
        }
        Update: {
          account_id?: string
          credit?: number
          debit?: number
          entry_id?: string
          id?: string
          memo?: string | null
          party_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "account_transactions"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "tally_voucher_queue"
            referencedColumns: ["crm_txn_id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      number_counters: {
        Row: {
          last_value: number
          scope: string
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          scope: string
        }
        Update: {
          last_value?: number
          scope?: string
        }
        Relationships: []
      }
      parties: {
        Row: {
          active: boolean
          address: string | null
          alt_mobile: string | null
          bank_details: string | null
          city: string | null
          contact_person: string | null
          created_at: string
          created_by: string | null
          gstin: string | null
          id: string
          is_sample: boolean
          mobile: string | null
          name: string
          notes: string | null
          opening_balance: number
          opening_balance_type: Database["public"]["Enums"]["balance_type"]
          pan: string | null
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          alt_mobile?: string | null
          bank_details?: string | null
          city?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          gstin?: string | null
          id?: string
          is_sample?: boolean
          mobile?: string | null
          name: string
          notes?: string | null
          opening_balance?: number
          opening_balance_type?: Database["public"]["Enums"]["balance_type"]
          pan?: string | null
          state?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          alt_mobile?: string | null
          bank_details?: string | null
          city?: string | null
          contact_person?: string | null
          created_at?: string
          created_by?: string | null
          gstin?: string | null
          id?: string
          is_sample?: boolean
          mobile?: string | null
          name?: string
          notes?: string | null
          opening_balance?: number
          opening_balance_type?: Database["public"]["Enums"]["balance_type"]
          pan?: string | null
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      party_roles: {
        Row: {
          party_id: string
          role: Database["public"]["Enums"]["party_role"]
        }
        ComputedFields: never
        Insert: {
          party_id: string
          role: Database["public"]["Enums"]["party_role"]
        }
        Update: {
          party_id?: string
          role?: Database["public"]["Enums"]["party_role"]
        }
        Relationships: [
          {
            foreignKeyName: "party_roles_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_roles_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      party_settlements: {
        Row: {
          amount: number
          batch_payload: Json | null
          batch_ref: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_ref: string | null
          created_at: string
          created_by: string | null
          description: string | null
          from_deal_id: string | null
          from_party_id: string
          from_truck_id: string | null
          id: string
          is_sample: boolean
          reference: string | null
          settlement_date: string
          settlement_no: string | null
          status: string
          to_deal_id: string | null
          to_party_id: string
          to_truck_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          batch_payload?: Json | null
          batch_ref?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          from_deal_id?: string | null
          from_party_id: string
          from_truck_id?: string | null
          id?: string
          is_sample?: boolean
          reference?: string | null
          settlement_date?: string
          settlement_no?: string | null
          status?: string
          to_deal_id?: string | null
          to_party_id: string
          to_truck_id?: string | null
        }
        Update: {
          amount?: number
          batch_payload?: Json | null
          batch_ref?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          from_deal_id?: string | null
          from_party_id?: string
          from_truck_id?: string | null
          id?: string
          is_sample?: boolean
          reference?: string | null
          settlement_date?: string
          settlement_no?: string | null
          status?: string
          to_deal_id?: string | null
          to_party_id?: string
          to_truck_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "party_settlements_from_deal_id_fkey"
            columns: ["from_deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_deal_id_fkey"
            columns: ["from_deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_party_id_fkey"
            columns: ["from_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_party_id_fkey"
            columns: ["from_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_truck_id_fkey"
            columns: ["from_truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_truck_id_fkey"
            columns: ["from_truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_deal_id_fkey"
            columns: ["to_deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_deal_id_fkey"
            columns: ["to_deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_party_id_fkey"
            columns: ["to_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_party_id_fkey"
            columns: ["to_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_truck_id_fkey"
            columns: ["to_truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_truck_id_fkey"
            columns: ["to_truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount: number
          created_at: string
          deal_id: string
          id: string
          payment_id: string
          truck_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          deal_id: string
          id?: string
          payment_id: string
          truck_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          deal_id?: string
          id?: string
          payment_id?: string
          truck_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_truck_id_fkey"
            columns: ["truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_truck_id_fkey"
            columns: ["truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          account_id: string
          amount: number
          bank_ref: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          client_ref: string | null
          created_at: string
          created_by: string | null
          id: string
          is_sample: boolean
          mode: Database["public"]["Enums"]["payment_mode"]
          party_id: string
          payment_date: string
          payment_no: string | null
          payment_type: Database["public"]["Enums"]["payment_type"]
          remarks: string | null
          status: string
          upi_ref: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          bank_ref?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_sample?: boolean
          mode?: Database["public"]["Enums"]["payment_mode"]
          party_id: string
          payment_date?: string
          payment_no?: string | null
          payment_type: Database["public"]["Enums"]["payment_type"]
          remarks?: string | null
          status?: string
          upi_ref?: string | null
        }
        Update: {
          account_id?: string
          amount?: number
          bank_ref?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          client_ref?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_sample?: boolean
          mode?: Database["public"]["Enums"]["payment_mode"]
          party_id?: string
          payment_date?: string
          payment_no?: string | null
          payment_type?: Database["public"]["Enums"]["payment_type"]
          remarks?: string | null
          status?: string
          upi_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      tally_ledger_map: {
        Row: {
          account_id: string | null
          id: string
          party_id: string | null
          tally_group: string | null
          tally_ledger_name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          id?: string
          party_id?: string | null
          tally_group?: string | null
          tally_ledger_name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string | null
          id?: string
          party_id?: string | null
          tally_group?: string | null
          tally_ledger_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tally_ledger_map_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tally_ledger_map_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tally_ledger_map_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: true
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tally_ledger_map_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: true
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      tally_sync_runs: {
        Row: {
          finished_at: string | null
          id: string
          message: string | null
          started_at: string
          started_by: string | null
          status: string
          vouchers_failed: number
          vouchers_sent: number
        }
        ComputedFields: never
        Insert: {
          finished_at?: string | null
          id?: string
          message?: string | null
          started_at?: string
          started_by?: string | null
          status?: string
          vouchers_failed?: number
          vouchers_sent?: number
        }
        Update: {
          finished_at?: string | null
          id?: string
          message?: string | null
          started_at?: string
          started_by?: string | null
          status?: string
          vouchers_failed?: number
          vouchers_sent?: number
        }
        Relationships: []
      }
      tally_vouchers: {
        Row: {
          entry_id: string
          last_attempt_at: string | null
          last_error: string | null
          run_id: string | null
          sync_status: string
          synced_at: string | null
          tally_master_id: string | null
          tally_voucher_no: string | null
          voucher_type: string
        }
        ComputedFields: never
        Insert: {
          entry_id: string
          last_attempt_at?: string | null
          last_error?: string | null
          run_id?: string | null
          sync_status?: string
          synced_at?: string | null
          tally_master_id?: string | null
          tally_voucher_no?: string | null
          voucher_type: string
        }
        Update: {
          entry_id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          run_id?: string | null
          sync_status?: string
          synced_at?: string | null
          tally_master_id?: string | null
          tally_voucher_no?: string | null
          voucher_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "tally_vouchers_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: true
            referencedRelation: "account_transactions"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "tally_vouchers_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tally_vouchers_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: true
            referencedRelation: "tally_voucher_queue"
            referencedColumns: ["crm_txn_id"]
          },
          {
            foreignKeyName: "tally_vouchers_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "tally_sync_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      account_balances: {
        Row: {
          account_number: string | null
          active: boolean | null
          balance: number | null
          bank_name: string | null
          code: string | null
          id: string | null
          kind: Database["public"]["Enums"]["account_kind"] | null
          name: string | null
          total_in: number | null
          total_out: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      account_transactions: {
        Row: {
          account_id: string | null
          account_kind: Database["public"]["Enums"]["account_kind"] | null
          account_name: string | null
          description: string | null
          entry_id: string | null
          entry_no: string | null
          id: string | null
          inflow: number | null
          outflow: number | null
          party_id: string | null
          payment_id: string | null
          source_type: string | null
          txn_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      adjustment_summary: {
        Row: {
          adj_date: string | null
          adj_no: string | null
          amount: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_name: string | null
          client_ref: string | null
          created_at: string | null
          created_by: string | null
          created_by_name: string | null
          deal_id: string | null
          deal_no: string | null
          description: string | null
          entry_no: string | null
          id: string | null
          is_sample: boolean | null
          party_id: string | null
          party_name: string | null
          status: string | null
          treatment: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "adjustments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "adjustments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_cross_dues: {
        Row: {
          amount: number | null
          borne: string | null
          deal_id: string | null
          items: number | null
          payer: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      deal_ledger: {
        Row: {
          created_at: string | null
          credit: number | null
          deal_id: string | null
          debit: number | null
          description: string | null
          entry_date: string | null
          entry_no: string | null
          id: string | null
          is_reversal: boolean | null
          party_id: string | null
          party_name: string | null
          payment_mode: Database["public"]["Enums"]["payment_mode"] | null
          reference: string | null
          txn_type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      deal_summary: {
        Row: {
          adjustment_net: number | null
          buyer_balance: number | null
          buyer_id: string | null
          buyer_name: string | null
          buyer_payment_terms: string | null
          buyer_received: number | null
          buyer_recovery: number | null
          buyer_settled_direct: number | null
          commodity_id: string | null
          commodity_name: string | null
          created_at: string | null
          created_by: string | null
          deal_date: string | null
          deal_no: string | null
          delivered_kg: number | null
          delivered_quantity: number | null
          delivered_trucks: number | null
          delivery_date: string | null
          delivery_location: string | null
          estimated_profit: number | null
          expected_delivery_date: string | null
          expected_qty_kg: number | null
          expected_quantity: number | null
          expense_payable: number | null
          freight_total: number | null
          gross_margin: number | null
          id: string | null
          in_transit_trucks: number | null
          is_final: boolean | null
          is_finalized: boolean | null
          is_sample: boolean | null
          loaded_kg: number | null
          loaded_quantity: number | null
          loading_exp: number | null
          loading_location: string | null
          margin_pct: number | null
          net_profit: number | null
          other_exp: number | null
          other_paid: number | null
          p_gst_applicable: boolean | null
          p_gst_pct: number | null
          p_gst_type: Database["public"]["Enums"]["gst_type"] | null
          p_hsn: string | null
          p_invoice_date: string | null
          p_invoice_no: string | null
          p_tax_inclusive: boolean | null
          payment_status: string | null
          profit_per_qtl: number | null
          purchase_amount: number | null
          purchase_date: string | null
          purchase_gross: number | null
          purchase_rate: number | null
          purchase_rate_mt: number | null
          purchase_rate_qtl: number | null
          purchase_rate_unit: Database["public"]["Enums"]["rate_unit"] | null
          purchase_tax: number | null
          purchase_total: number | null
          quantity_unit: string | null
          remarks: string | null
          s_gst_applicable: boolean | null
          s_gst_pct: number | null
          s_gst_type: Database["public"]["Enums"]["gst_type"] | null
          s_hsn: string | null
          s_invoice_date: string | null
          s_invoice_no: string | null
          s_tax_inclusive: boolean | null
          sales_amount: number | null
          sales_gross: number | null
          sales_tax: number | null
          sales_total: number | null
          selling_rate: number | null
          selling_rate_mt: number | null
          selling_rate_qtl: number | null
          selling_rate_unit: Database["public"]["Enums"]["rate_unit"] | null
          shortage_kg: number | null
          shortage_pct: number | null
          shortage_quantity: number | null
          status: Database["public"]["Enums"]["deal_status"] | null
          supplier_balance: number | null
          supplier_id: string | null
          supplier_name: string | null
          supplier_paid: number | null
          supplier_payment_terms: string | null
          supplier_recovery: number | null
          supplier_settled_direct: number | null
          transport_balance: number | null
          transport_exp: number | null
          transport_exp_other: number | null
          transport_paid: number | null
          truck_count: number | null
          unloading_exp: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deals_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_commodity_id_fkey"
            columns: ["commodity_id"]
            isOneToOne: false
            referencedRelation: "commodities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_report: {
        Row: {
          amount: number | null
          category_id: string | null
          category_name: string | null
          commodity_id: string | null
          created_at: string | null
          deal_date: string | null
          deal_id: string | null
          deal_no: string | null
          description: string | null
          expense_date: string | null
          gst_applicable: boolean | null
          gst_pct: number | null
          gst_type: Database["public"]["Enums"]["gst_type"] | null
          id: string | null
          invoice_date: string | null
          invoice_no: string | null
          paid_by: string | null
          payee_name: string | null
          payee_party_id: string | null
          payer: string | null
          side: Database["public"]["Enums"]["expense_side"] | null
          tax: number | null
          tax_inclusive: boolean | null
          taxable: number | null
          total: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deal_expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_payee_party_id_fkey"
            columns: ["payee_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_expenses_payee_party_id_fkey"
            columns: ["payee_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_commodity_id_fkey"
            columns: ["commodity_id"]
            isOneToOne: false
            referencedRelation: "commodities"
            referencedColumns: ["id"]
          },
        ]
      }
      party_balances: {
        Row: {
          active: boolean | null
          balance: number | null
          city: string | null
          gstin: string | null
          id: string | null
          is_sample: boolean | null
          mobile: string | null
          name: string | null
          opening_net: number | null
          roles: string[] | null
          total_credit: number | null
          total_debit: number | null
          total_expenses: number | null
          total_freight: number | null
          total_payments: number | null
          total_purchases: number | null
          total_receipts: number | null
          total_sales: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      party_ledger: {
        Row: {
          created_at: string | null
          credit: number | null
          deal_id: string | null
          deal_no: string | null
          debit: number | null
          description: string | null
          entry_date: string | null
          entry_no: string | null
          id: string | null
          is_reversal: boolean | null
          party_id: string | null
          payment_id: string | null
          payment_mode: Database["public"]["Enums"]["payment_mode"] | null
          reference: string | null
          source_type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_lines_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_summary: {
        Row: {
          account_id: string | null
          account_kind: Database["public"]["Enums"]["account_kind"] | null
          account_name: string | null
          allocated: number | null
          amount: number | null
          bank_ref: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          client_ref: string | null
          created_at: string | null
          created_by: string | null
          id: string | null
          is_sample: boolean | null
          mode: Database["public"]["Enums"]["payment_mode"] | null
          party_id: string | null
          party_name: string | null
          payment_date: string | null
          payment_no: string | null
          payment_type: Database["public"]["Enums"]["payment_type"] | null
          remarks: string | null
          status: string | null
          unallocated: number | null
          upi_ref: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      settlement_summary: {
        Row: {
          amount: number | null
          batch_ref: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          client_ref: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          from_deal_id: string | null
          from_deal_no: string | null
          from_party_id: string | null
          from_party_name: string | null
          from_truck_id: string | null
          from_vehicle_no: string | null
          id: string | null
          is_sample: boolean | null
          reference: string | null
          settlement_date: string | null
          settlement_no: string | null
          status: string | null
          to_deal_id: string | null
          to_deal_no: string | null
          to_party_id: string | null
          to_party_name: string | null
          to_truck_id: string | null
          to_vehicle_no: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "party_settlements_from_deal_id_fkey"
            columns: ["from_deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_deal_id_fkey"
            columns: ["from_deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_party_id_fkey"
            columns: ["from_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_party_id_fkey"
            columns: ["from_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_truck_id_fkey"
            columns: ["from_truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_from_truck_id_fkey"
            columns: ["from_truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_deal_id_fkey"
            columns: ["to_deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_deal_id_fkey"
            columns: ["to_deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_party_id_fkey"
            columns: ["to_party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_party_id_fkey"
            columns: ["to_party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_truck_id_fkey"
            columns: ["to_truck_id"]
            isOneToOne: false
            referencedRelation: "deal_trucks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_settlements_to_truck_id_fkey"
            columns: ["to_truck_id"]
            isOneToOne: false
            referencedRelation: "truck_summary"
            referencedColumns: ["id"]
          },
        ]
      }
      tally_voucher_queue: {
        Row: {
          amount: number | null
          created_at: string | null
          crm_txn_id: string | null
          deal_id: string | null
          deal_no: string | null
          description: string | null
          entry_date: string | null
          entry_no: string | null
          is_reversal: boolean | null
          last_attempt_at: string | null
          last_error: string | null
          reverses_id: string | null
          source_id: string | null
          source_type: string | null
          sync_status: string | null
          synced_at: string | null
          tally_master_id: string | null
          tally_voucher_no: string | null
          voucher_type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "account_transactions"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "tally_voucher_queue"
            referencedColumns: ["crm_txn_id"]
          },
        ]
      }
      truck_summary: {
        Row: {
          buyer_net_kg: number | null
          buyer_quantity: number | null
          created_at: string | null
          deal_id: string | null
          delivery_date: string | null
          driver_mobile: string | null
          driver_name: string | null
          freight_amount: number | null
          freight_paid: number | null
          freight_qty_kg: number | null
          freight_rate: number | null
          freight_rate_unit: Database["public"]["Enums"]["rate_unit"] | null
          id: string | null
          loading_date: string | null
          lr_no: string | null
          paid_by: string | null
          payer: string | null
          remarks: string | null
          shortage_kg: number | null
          shortage_pct: number | null
          shortage_quantity: number | null
          status: Database["public"]["Enums"]["truck_status"] | null
          supplier_net_kg: number | null
          supplier_quantity: number | null
          transporter_id: string | null
          transporter_name: string | null
          updated_at: string | null
          vehicle_no: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deal_trucks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deal_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_transporter_id_fkey"
            columns: ["transporter_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_trucks_transporter_id_fkey"
            columns: ["transporter_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      acct: { Args: { _code: string }; Returns: string }
      allocate_payment: {
        Args: { _allocations: Json; _payment_id: string }
        Returns: undefined
      }
      can_post: { Args: Record<PropertyKey, never>; Returns: boolean }
      cancel_adjustment: {
        Args: { _adjustment_id: string; _reason: string }
        Returns: undefined
      }
      cancel_payment: {
        Args: { _payment_id: string; _reason: string }
        Returns: undefined
      }
      cancel_settlement: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      cost_note: { Args: { _borne: string; _payer: string }; Returns: string }
      create_adjustment: { Args: { _adj: Json }; Returns: string }
      create_payment: {
        Args: { _allocations?: Json; _payment: Json }
        Returns: string
      }
      create_settlement: { Args: { _s: Json }; Returns: string }
      create_settlement_batch: {
        Args: { _from_allocations: Json; _s: Json; _to_allocations: Json }
        Returns: string[]
      }
      deal_quantity: {
        Args: { _deal: string; _paired?: boolean; _side: string }
        Returns: number
      }
      deal_trade_amount: {
        Args: { _deal: string; _side: string }
        Returns: number
      }
      fy_label: { Args: { d: string }; Returns: string }
      generate_sample_data: { Args: Record<PropertyKey, never>; Returns: Json }
      gst_split: {
        Args: {
          _amount: number
          _applicable: boolean
          _inclusive: boolean
          _pct: number
        }
        Returns: Record<string, unknown>
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      next_number: { Args: { _d: string; _prefix: string }; Returns: string }
      party_control: {
        Args: { _deal: string; _party: string }
        Returns: string
      }
      party_word: { Args: { _v: string }; Returns: string }
      quantity_scale: { Args: { _unit: string }; Returns: number }
      rate_per_kg: {
        Args: { _rate: number; _unit: Database["public"]["Enums"]["rate_unit"] }
        Returns: number
      }
      refresh_deal_status: { Args: { _deal_id: string }; Returns: undefined }
      remove_sample_data: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reverse_entry: {
        Args: { _entry_id: string; _reason?: string }
        Returns: string
      }
      sync_deal_postings: { Args: { _deal_id: string }; Returns: undefined }
      sync_entry: {
        Args: {
          _date: string
          _deal: string
          _desc: string
          _lines: Json
          _payment: string
          _source_id: string
          _source_type: string
        }
        Returns: string
      }
      weight_unit: { Args: { _unit: string }; Returns: boolean }
    }
    Enums: {
      account_kind:
        | "cash"
        | "bank"
        | "financial"
        | "purchase"
        | "sales"
        | "expense"
        | "freight"
        | "payable"
        | "receivable"
        | "tax"
        | "equity"
      app_role: "admin" | "employee"
      balance_type: "dr" | "cr"
      deal_status:
        | "draft"
        | "confirmed"
        | "loading"
        | "in_transit"
        | "partially_delivered"
        | "delivered"
        | "completed"
        | "cancelled"
      expense_side: "supplier" | "buyer" | "transport" | "other"
      gst_type: "intra" | "inter"
      party_role: "supplier" | "buyer" | "transporter" | "other"
      payment_mode: "cash" | "bank_transfer" | "upi" | "cheque" | "other"
      payment_type:
        | "supplier_payment"
        | "buyer_receipt"
        | "transporter_payment"
        | "other_payment"
        | "other_receipt"
      rate_unit: "quintal" | "mt" | "kg"
      truck_status:
        | "pending_loading"
        | "loaded"
        | "in_transit"
        | "delivered"
        | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_kind: [
        "cash",
        "bank",
        "financial",
        "purchase",
        "sales",
        "expense",
        "freight",
        "payable",
        "receivable",
        "tax",
        "equity",
      ],
      app_role: ["admin", "employee"],
      balance_type: ["dr", "cr"],
      deal_status: [
        "draft",
        "confirmed",
        "loading",
        "in_transit",
        "partially_delivered",
        "delivered",
        "completed",
        "cancelled",
      ],
      expense_side: ["supplier", "buyer", "transport", "other"],
      gst_type: ["intra", "inter"],
      party_role: ["supplier", "buyer", "transporter", "other"],
      payment_mode: ["cash", "bank_transfer", "upi", "cheque", "other"],
      payment_type: [
        "supplier_payment",
        "buyer_receipt",
        "transporter_payment",
        "other_payment",
        "other_receipt",
      ],
      rate_unit: ["quintal", "mt", "kg"],
      truck_status: [
        "pending_loading",
        "loaded",
        "in_transit",
        "delivered",
        "cancelled",
      ],
    },
  },
} as const
