--
-- PostgreSQL database dump
--


-- Dumped from database version 18.7 (Ubuntu 18.7-0ubuntu0.26.04.1)
-- Dumped by pg_dump version 18.7 (Ubuntu 18.7-0ubuntu0.26.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: adonis_schema; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.adonis_schema (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    batch integer NOT NULL,
    migration_time timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: adonis_schema_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.adonis_schema_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: adonis_schema_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.adonis_schema_id_seq OWNED BY public.adonis_schema.id;


--
-- Name: adonis_schema_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.adonis_schema_versions (
    version integer NOT NULL
);


--
-- Name: ai_purchase_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_purchase_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    supplier_purchase_id uuid NOT NULL,
    front_image_id uuid,
    side_image_id uuid,
    selected_product_id uuid,
    qty integer DEFAULT 1 NOT NULL,
    price_per_unit numeric(18,2) DEFAULT '0'::numeric NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    ai_result jsonb,
    edited_result jsonb,
    error_message text,
    attempt_count integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone,
    model character varying(255),
    response_id character varying(255),
    input_tokens integer,
    output_tokens integer,
    started_at timestamp with time zone,
    finished_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ai_purchase_items_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'succeeded'::text, 'failed'::text])))
);


--
-- Name: calculation_inputs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_inputs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    item_id uuid NOT NULL,
    owner_type character varying(255) NOT NULL,
    owner_id uuid NOT NULL,
    value numeric(20,8) NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: calculation_item_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_item_results (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    item_id uuid NOT NULL,
    owner_type character varying(255) NOT NULL,
    owner_id uuid NOT NULL,
    value numeric(20,8) NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: calculation_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    template_id uuid NOT NULL,
    code character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    order_index integer NOT NULL,
    calc_type text NOT NULL,
    operator text,
    fixed_value numeric(14,2),
    percentage_value numeric(5,2),
    description text,
    parent_id uuid,
    is_result boolean DEFAULT false,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    template_ref_id uuid,
    CONSTRAINT calculation_items_calc_type_check CHECK ((calc_type = ANY (ARRAY['fixed_value'::text, 'percentage_value'::text, 'formula'::text, 'calc_result'::text, 'aggregate'::text, 'group_display'::text, 'fixed_input'::text, 'percentage_input'::text]))),
    CONSTRAINT calculation_items_operator_check CHECK ((operator = ANY (ARRAY['+'::text, '-'::text, '*'::text, '/'::text])))
);


--
-- Name: calculation_operands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_operands (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    item_id uuid,
    operand_type text NOT NULL,
    operand_ref uuid,
    fixed_value numeric(14,2),
    percentage_value numeric(5,2),
    "position" integer DEFAULT 1,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT calculation_operands_operand_type_check CHECK ((operand_type = ANY (ARRAY['item'::text, 'fixed'::text, 'percentage'::text])))
);


--
-- Name: calculation_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_results (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    template_id uuid,
    owner_type character varying(255),
    owner_id uuid,
    value numeric(20,8),
    calculated_at timestamp with time zone,
    created_at timestamp with time zone
);


--
-- Name: calculation_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calculation_templates (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(255),
    version integer DEFAULT 1,
    description text,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: component_consumptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.component_consumptions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    source_receipt_id uuid NOT NULL,
    purchase_detail_component_id uuid NOT NULL,
    completion_inbound_item_id uuid,
    quantity numeric(14,4) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: component_stock_lots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.component_stock_lots (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    inbound_component_receipt_id uuid NOT NULL,
    purchase_detail_component_id uuid NOT NULL,
    product_component_id uuid,
    warehouse_id uuid NOT NULL,
    warehouse_location_id uuid NOT NULL,
    initial_quantity numeric(14,4) NOT NULL,
    available_quantity numeric(14,4) NOT NULL,
    stored_by uuid,
    stored_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: component_stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.component_stock_movements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    component_stock_lot_id uuid,
    purchase_detail_component_id uuid NOT NULL,
    product_component_id uuid,
    warehouse_id uuid NOT NULL,
    warehouse_location_id uuid NOT NULL,
    movement_type text NOT NULL,
    quantity numeric(14,4) NOT NULL,
    reference_inbound_item_id uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT component_stock_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['storage_in'::text, 'production_out'::text, 'adjustment'::text])))
);


--
-- Name: divisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.divisions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    code character varying(255)
);


--
-- Name: images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.images (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    owner_type character varying(255) NOT NULL,
    owner_id uuid NOT NULL,
    path text NOT NULL,
    sort_order integer DEFAULT 0,
    is_primary boolean DEFAULT false,
    created_at timestamp with time zone,
    role text DEFAULT 'other'::text NOT NULL,
    content_sha256 character varying(64),
    perceptual_hash character varying(64),
    embedding jsonb,
    embedding_provider character varying(120),
    CONSTRAINT images_role_check CHECK ((role = ANY (ARRAY['front'::text, 'side'::text, 'other'::text])))
);


--
-- Name: inbound_component_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbound_component_receipts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    inbound_item_id uuid NOT NULL,
    purchase_detail_component_id uuid CONSTRAINT inbound_component_receipts_purchase_detail_component_i_not_null NOT NULL,
    expected_qty numeric(14,4) NOT NULL,
    received_qty numeric(14,4) NOT NULL,
    good_qty numeric(14,4) NOT NULL,
    rejected_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: inbound_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbound_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    inbound_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    expected_qty numeric(14,4),
    received_qty numeric(14,4) NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    receipt_mode character varying(20) DEFAULT 'finished'::character varying NOT NULL
);


--
-- Name: inbounds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbounds (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    inbound_number character varying(255) NOT NULL,
    warehouse_id uuid NOT NULL,
    source_type character varying(50) NOT NULL,
    source_id uuid,
    received_by uuid NOT NULL,
    received_at timestamp with time zone NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.locations (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    type text NOT NULL,
    name character varying(255) NOT NULL,
    address text,
    sort_order integer,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT locations_type_check CHECK ((type = ANY (ARRAY['import_movement'::text, 'local_movement'::text, 'warehouse'::text])))
);


--
-- Name: marking_code_daily_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.marking_code_daily_counters (
    purchase_date date NOT NULL,
    last_number integer NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: marking_code_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.marking_code_details (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    marking_code_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    line_no integer NOT NULL,
    qty integer,
    total_cbm numeric(18,6),
    product_id uuid,
    supplier_id uuid,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: marking_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.marking_codes (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    code character varying(255) NOT NULL,
    purchase_id uuid,
    supplier_id uuid,
    prefix character varying(255) NOT NULL,
    segment_1 character varying(255) NOT NULL,
    segment_2 character varying(255),
    segment_3 character varying(255),
    segment_4 character varying(255),
    shipment_method character varying(255) NOT NULL,
    supplier_code character varying(255) NOT NULL,
    running_number integer NOT NULL,
    total_cbm numeric(18,6) DEFAULT '0'::numeric,
    carton_qty integer DEFAULT 0,
    code_parts jsonb,
    download_count integer DEFAULT 0,
    last_downloaded_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    city_code character varying(255),
    purchase_batch character varying(255),
    purchase_date date
);


--
-- Name: outbound_item_units; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbound_item_units (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    outbound_item_id uuid NOT NULL,
    stock_unit_id uuid NOT NULL,
    warehouse_location_id uuid NOT NULL,
    qr_value character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    scan_group_id uuid,
    scanned_bundle_id uuid,
    scanned_code character varying(255)
);


--
-- Name: outbound_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbound_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    outbound_id uuid NOT NULL,
    product_id uuid NOT NULL,
    purchase_request_item_id uuid,
    requested_qty_snapshot numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    planned_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    shipped_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    variance_reason text,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: outbounds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbounds (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    outbound_number character varying(255) NOT NULL,
    source_warehouse_id uuid NOT NULL,
    destination_warehouse_id uuid NOT NULL,
    purchase_request_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    notes text,
    created_by uuid,
    shipped_by uuid,
    shipped_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    taken_by character varying(255),
    taker_app character varying(255),
    taker_code character varying(255),
    taken_at timestamp with time zone,
    CONSTRAINT outbounds_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'cancelled'::text])))
);


--
-- Name: persons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.persons (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    category text NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT persons_category_check CHECK ((category = ANY (ARRAY['forwarder'::text, 'goods_pic'::text])))
);


--
-- Name: product_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_categories (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    code character varying(255)
);


--
-- Name: product_components; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_components (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    product_id uuid NOT NULL,
    code character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    quantity_per_unit numeric(14,4) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: product_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_types (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    code character varying(255)
);


--
-- Name: product_units; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_units (
    id uuid DEFAULT public.uuid_generate_v4() CONSTRAINT units_id_not_null NOT NULL,
    name character varying(255) CONSTRAINT units_name_not_null NOT NULL,
    description text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    code character varying(255),
    trade_name character varying(255),
    description text,
    category_id uuid,
    type_id uuid,
    allocation character varying(255),
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    length_cm numeric(10,2) DEFAULT '0'::numeric,
    width_cm numeric(10,2) DEFAULT '0'::numeric,
    height_cm numeric(10,2) DEFAULT '0'::numeric,
    diameter_cm numeric(10,2) DEFAULT '0'::numeric,
    cbm_per_unit numeric(18,6) DEFAULT '0'::numeric,
    weight_kg numeric(10,2) DEFAULT '0'::numeric,
    shape character varying(255),
    color character varying(255),
    base_price numeric(15,2) DEFAULT '0'::numeric,
    branch_pickup_price numeric(15,2) DEFAULT '0'::numeric,
    unit_id uuid
);


--
-- Name: purchase_audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_audit_events (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    actor_user_id uuid,
    action character varying(100) NOT NULL,
    resource_type character varying(50) NOT NULL,
    resource_id uuid,
    old_values jsonb,
    new_values jsonb,
    request_id character varying(100),
    ip_address character varying(45),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: purchase_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_batches (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    batch_number character varying(255) NOT NULL,
    purchase_type text NOT NULL,
    country character varying(3),
    countries character varying(3)[],
    departure_date date,
    exchange_rate numeric(16,6),
    target_cbm numeric(18,6) DEFAULT '0'::numeric,
    grand_total_cbm numeric(18,6) DEFAULT '0'::numeric,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchase_batches_purchase_type_check CHECK ((purchase_type = ANY (ARRAY['import'::text, 'local'::text])))
);


--
-- Name: purchase_detail_components; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_detail_components (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_detail_id uuid NOT NULL,
    product_component_id uuid,
    component_code character varying(255) NOT NULL,
    component_name character varying(255) NOT NULL,
    quantity_per_unit numeric(14,4) NOT NULL,
    expected_qty numeric(14,4) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: purchase_detail_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_detail_movements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_detail_id uuid NOT NULL,
    location_id uuid NOT NULL,
    date date,
    created_by uuid,
    created_at timestamp with time zone
);


--
-- Name: purchase_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_details (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_id uuid,
    product_id uuid NOT NULL,
    qty integer NOT NULL,
    responsible_person_id uuid,
    target_warehouse_id uuid,
    target_division_id uuid,
    supplier_id uuid,
    currency character varying(3),
    price_per_unit numeric(15,2),
    total_unit_price numeric(15,2),
    mould_price numeric(15,2),
    mould_qty integer,
    total_mould_price numeric(15,2),
    discount numeric(15,2),
    shipping_cost numeric(15,2),
    total_price numeric(15,2),
    forwarder_id uuid,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    invoice_number character varying(255),
    payment_number character varying(255),
    code character varying(255),
    purchase_detail_number integer,
    cbm_per_unit numeric(18,6) DEFAULT '0'::numeric,
    total_cbm numeric(18,6) DEFAULT '0'::numeric,
    exchange_rate numeric(10,2),
    supplier_purchase_id uuid,
    variant_id uuid,
    variant_name character varying(120),
    variant_code character varying(120),
    measurement_status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    CONSTRAINT purchase_details_measurement_status_check CHECK (((measurement_status)::text = ANY ((ARRAY['pending'::character varying, 'completed'::character varying, 'not_required'::character varying])::text[])))
);


--
-- Name: purchase_detail_measurements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_detail_measurements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_detail_id uuid NOT NULL,
    length_mm numeric(12,3),
    width_mm numeric(12,3),
    height_mm numeric(12,3),
    diameter_mm numeric(12,3),
    cbm_per_unit numeric(18,6),
    method character varying(32) DEFAULT 'warehouse'::character varying NOT NULL,
    source character varying(32) DEFAULT 'warehouse'::character varying NOT NULL,
    measured_by uuid,
    measured_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchase_detail_measurements_pkey PRIMARY KEY (id),
    CONSTRAINT purchase_detail_measurements_purchase_detail_id_unique UNIQUE (purchase_detail_id)
);

CREATE INDEX purchase_detail_measurements_measured_at_index
    ON public.purchase_detail_measurements USING btree (measured_at);


--
-- Name: purchase_invoice_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_invoice_details (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_invoice_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty integer NOT NULL,
    price_per_unit numeric(15,2),
    total_unit_price numeric(15,2),
    mould_price numeric(15,2),
    mould_qty integer,
    total_mould_price numeric(15,2),
    discount numeric(15,2),
    shipping_cost numeric(15,2),
    total_price numeric(15,2),
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    cbm_per_unit numeric(18,6) DEFAULT '0'::numeric,
    total_cbm numeric(18,6) DEFAULT '0'::numeric,
    purchase_detail_id uuid
);


--
-- Name: purchase_invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_invoices (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_id uuid NOT NULL,
    type text NOT NULL,
    invoice_number character varying(255) NOT NULL,
    invoice_date date,
    is_active boolean DEFAULT true,
    supplier_id uuid,
    currency character varying(3),
    created_at timestamp with time zone,
    grand_total_cbm numeric(18,6) DEFAULT '0'::numeric,
    exchange_rate numeric(10,2),
    total_amount numeric(18,2) DEFAULT '0'::numeric,
    due_date date,
    CONSTRAINT purchase_invoices_type_check CHECK ((type = ANY (ARRAY['proforma_invoice'::text, 'purchase_invoice'::text, 'internal'::text])))
);


--
-- Name: purchase_master_data_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_master_data_requests (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    request_type character varying(20) NOT NULL,
    requested_by uuid,
    payload jsonb NOT NULL,
    status character varying(20) DEFAULT 'submitted'::character varying NOT NULL,
    resolved_master_id uuid,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    source character varying(32) DEFAULT 'manual'::character varying NOT NULL,
    source_entity_id uuid,
    CONSTRAINT purchase_master_data_requests_request_type_check CHECK (((request_type)::text = ANY ((ARRAY['product'::character varying, 'supplier'::character varying])::text[]))),
    CONSTRAINT purchase_master_data_requests_status_check CHECK (((status)::text = ANY ((ARRAY['submitted'::character varying, 'approved'::character varying, 'rejected'::character varying, 'fulfilled'::character varying])::text[])))
);


--
-- Name: purchase_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_payments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    payment_number character varying(255) NOT NULL,
    purchase_invoice_id uuid,
    payment_date date NOT NULL,
    method text NOT NULL,
    from_account_id uuid,
    to_account_id uuid,
    currency character varying(255) NOT NULL,
    exchange_rate numeric(16,6),
    amount numeric(18,2) NOT NULL,
    notes text,
    created_at timestamp with time zone NOT NULL,
    supplier_purchase_id uuid,
    base_amount numeric(18,2)
);


--
-- Name: purchase_reconciliation_exceptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_reconciliation_exceptions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    run_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    exception_type character varying(30) NOT NULL,
    ordered_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    received_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    stored_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    variance_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    status character varying(20) DEFAULT 'open'::character varying NOT NULL,
    owner_user_id uuid,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    resolution_notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchase_reconciliation_exceptions_exception_type_check CHECK (((exception_type)::text = ANY ((ARRAY['over_receipt'::character varying, 'under_receipt'::character varying, 'storage_gap'::character varying, 'duplicate_candidate'::character varying, 'missing_bridge'::character varying, 'missing_master'::character varying, 'total_mismatch'::character varying, 'orphan_reference'::character varying])::text[]))),
    CONSTRAINT purchase_reconciliation_exceptions_status_check CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'acknowledged'::character varying, 'resolved'::character varying, 'false_positive'::character varying])::text[])))
);


--
-- Name: purchase_reconciliation_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_reconciliation_runs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    run_date date NOT NULL,
    cutoff_at timestamp with time zone NOT NULL,
    started_by uuid,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp with time zone,
    status character varying(20) DEFAULT 'running'::character varying NOT NULL,
    summary jsonb,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchase_reconciliation_runs_status_check CHECK (((status)::text = ANY ((ARRAY['running'::character varying, 'completed'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: purchase_request_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_request_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_request_id uuid NOT NULL,
    product_id uuid NOT NULL,
    requested_qty numeric(14,4) NOT NULL,
    approved_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    fulfilled_qty numeric(14,4) DEFAULT '0'::numeric NOT NULL,
    fullfilled_by_purchase_detail_id uuid,
    variant_id uuid,
    notes text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: purchase_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_requests (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    request_number character varying(255) NOT NULL,
    requester_warehouse_id uuid NOT NULL,
    source_warehouse_id uuid NOT NULL,
    requester_division_id uuid NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    requested_by uuid,
    approved_by uuid,
    requested_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    approved_at timestamp with time zone,
    notes text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT purchase_requests_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'approved'::text, 'rejected'::text, 'fulfilled'::text, 'cancelled'::text])))
);


--
-- Name: purchases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchases (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_number character varying(255) NOT NULL,
    purchase_type text NOT NULL,
    country character varying(3),
    batch_number character varying(255),
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    grand_total_cbm numeric(18,6) DEFAULT '0'::numeric,
    target_cbm numeric(18,6) DEFAULT '0'::numeric,
    exchange_rate numeric(10,2),
    CONSTRAINT purchases_purchase_type_check CHECK ((purchase_type = ANY (ARRAY['import'::text, 'local'::text])))
);


--
-- Name: qc; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qc (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    purchase_id uuid NOT NULL,
    date date,
    qc_by uuid,
    qc_location_id uuid,
    notes text,
    created_at timestamp with time zone
);


--
-- Name: qc_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.qc_records (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    qc_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    qc_result character varying(255),
    qty_pass integer,
    qty_repair integer,
    qty_broken integer,
    total_qc integer,
    purchase_difference integer,
    notes text,
    created_at timestamp with time zone
);


--
-- Name: stock_bundles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_bundles (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    qr_value character varying(255) NOT NULL,
    inbound_item_id uuid NOT NULL,
    parent_bundle_id uuid,
    initial_piece_count integer NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid,
    retired_by uuid,
    retired_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT stock_bundles_status_check CHECK ((status = ANY (ARRAY['active'::text, 'split'::text])))
);


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    product_id uuid NOT NULL,
    warehouse_id uuid NOT NULL,
    quantity numeric(14,4) NOT NULL,
    movement_type text NOT NULL,
    reference_type character varying(255),
    reference_id uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    from_location_id uuid,
    to_location_id uuid,
    created_by uuid,
    CONSTRAINT stock_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['purchase_in'::text, 'transfer_in'::text, 'transfer_out'::text, 'adjustment'::text])))
);


--
-- Name: stock_transfer_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_transfer_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    stock_transfer_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity numeric(14,4) NOT NULL,
    destination_warehouse_id uuid NOT NULL
);


--
-- Name: stock_transfers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_transfers (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    from_warehouse_id uuid NOT NULL,
    status text DEFAULT 'draft'::text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT stock_transfers_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'approved'::text, 'in_transit'::text, 'completed'::text, 'cancelled'::text])))
);


--
-- Name: stock_units; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_units (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    inbound_item_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    product_id uuid NOT NULL,
    warehouse_id uuid NOT NULL,
    warehouse_location_id uuid,
    piece_no integer NOT NULL,
    qr_value character varying(255) NOT NULL,
    condition_status text,
    status text DEFAULT 'issued'::text NOT NULL,
    stored_at timestamp with time zone,
    stored_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    condition_notes text,
    expired_date date,
    bundle_id uuid,
    CONSTRAINT stock_units_condition_status_check CHECK ((condition_status = ANY (ARRAY['good'::text, 'bad'::text]))),
    CONSTRAINT stock_units_status_check CHECK ((status = ANY (ARRAY['issued'::text, 'stored'::text, 'allocated'::text, 'shipped'::text, 'cancelled'::text])))
);


--
-- Name: stocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stocks (
    product_id uuid NOT NULL,
    warehouse_id uuid NOT NULL,
    warehouse_location_id uuid NOT NULL,
    quantity numeric(14,4) DEFAULT '0'::numeric NOT NULL
);


--
-- Name: storage_session_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.storage_session_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    storage_session_id uuid NOT NULL,
    stock_unit_id uuid NOT NULL,
    product_id uuid NOT NULL,
    purchase_detail_id uuid NOT NULL,
    qr_value character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    condition_notes text,
    scan_group_id uuid,
    scanned_bundle_id uuid,
    scanned_code character varying(255)
);


--
-- Name: storage_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.storage_sessions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    session_number character varying(255) NOT NULL,
    warehouse_id uuid NOT NULL,
    warehouse_location_id uuid NOT NULL,
    condition_status text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    notes text,
    started_by uuid NOT NULL,
    started_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    submitted_by uuid,
    submitted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    expired_date date,
    CONSTRAINT storage_sessions_condition_status_check CHECK ((condition_status = ANY (ARRAY['good'::text, 'bad'::text]))),
    CONSTRAINT storage_sessions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'cancelled'::text])))
);


--
-- Name: supplier_contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_contacts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    supplier_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    phone character varying(255),
    created_at timestamp with time zone,
    updated_at timestamp with time zone
);


--
-- Name: supplier_purchase_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_purchase_attachments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    supplier_purchase_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    path text NOT NULL,
    mime_type character varying(255),
    size bigint DEFAULT '0'::bigint NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: supplier_purchase_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_purchase_items (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    supplier_purchase_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty integer NOT NULL,
    price_per_unit numeric(18,2) DEFAULT '0'::numeric NOT NULL,
    target_warehouse_id uuid,
    target_division_id uuid,
    purchase_request_item_id uuid,
    variant_id uuid,
    variant_name character varying(120),
    variant_code character varying(120),
    notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT supplier_purchase_items_qty_check CHECK ((qty > 0))
);


--
-- Name: supplier_purchases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_purchases (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    internal_number character varying(255) NOT NULL,
    purchase_type text DEFAULT 'local'::text NOT NULL,
    purchase_batch_id uuid,
    supplier_id uuid NOT NULL,
    supplier_invoice_number character varying(255),
    invoice_date date,
    currency character varying(3) DEFAULT 'IDR'::character varying NOT NULL,
    exchange_rate numeric(16,6),
    due_date date,
    status text DEFAULT 'draft'::text NOT NULL,
    total_amount numeric(18,2) DEFAULT '0'::numeric NOT NULL,
    total_paid numeric(18,2) DEFAULT '0'::numeric NOT NULL,
    finalized_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    additional_note text,
    input_method character varying(16) DEFAULT 'legacy'::character varying NOT NULL,
    workflow_status text DEFAULT 'draft'::text NOT NULL,
    reviewed_at timestamp with time zone,
    approved_at timestamp with time zone,
    CONSTRAINT supplier_purchases_purchase_type_check CHECK ((purchase_type = ANY (ARRAY['import'::text, 'local'::text]))),
    CONSTRAINT supplier_purchases_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'finalized'::text, 'cancelled'::text]))),
    CONSTRAINT supplier_purchases_workflow_status_check CHECK ((workflow_status = ANY (ARRAY['draft'::text, 'reviewed'::text, 'approved'::text, 'finalized'::text, 'cancelled'::text])))
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    address character varying(255),
    city character varying(255),
    currency character varying(3),
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    code character varying(255)
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    full_name character varying(255),
    username character varying(254) NOT NULL,
    password character varying(255) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone,
    role text DEFAULT 'branch_warehouse_staff'::text,
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['superadmin'::text, 'cogs_staff'::text, 'main_warehouse_staff'::text, 'main_warehouse_supervisor'::text, 'branch_warehouse_staff'::text, 'procurement'::text])))
);


--
-- Name: warehouse_floor_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.warehouse_floor_plans (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    warehouse_id uuid NOT NULL,
    floor_number integer NOT NULL,
    image_path text NOT NULL,
    original_name character varying(255) NOT NULL,
    x_position integer DEFAULT 0 NOT NULL,
    y_position integer DEFAULT 0 NOT NULL,
    width integer DEFAULT 800 NOT NULL,
    height integer DEFAULT 600 NOT NULL,
    opacity numeric(3,2) DEFAULT 0.5 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: warehouse_locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.warehouse_locations (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    zone_id uuid NOT NULL,
    code character varying(255) NOT NULL,
    x_position integer DEFAULT 0 NOT NULL,
    y_position integer DEFAULT 0 NOT NULL,
    width integer DEFAULT 100 NOT NULL,
    height integer DEFAULT 100 NOT NULL,
    max_quantity numeric(14,4),
    metadata json,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    length_cm numeric(12,2),
    width_cm numeric(12,2),
    height_cm numeric(12,2)
);


--
-- Name: warehouse_zones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.warehouse_zones (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    warehouse_id uuid NOT NULL,
    type text NOT NULL,
    name character varying(255) NOT NULL,
    code character varying(255),
    x_position integer DEFAULT 0 NOT NULL,
    y_position integer DEFAULT 0 NOT NULL,
    width integer DEFAULT 200 NOT NULL,
    height integer DEFAULT 200 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    floor_number integer DEFAULT 1,
    rack_image_path text,
    rack_image_original_name character varying(255),
    rack_image_x_position integer DEFAULT 0 NOT NULL,
    rack_image_y_position integer DEFAULT 0 NOT NULL,
    rack_image_width integer DEFAULT 800 NOT NULL,
    rack_image_height integer DEFAULT 600 NOT NULL,
    rack_image_opacity numeric(3,2) DEFAULT 0.5 NOT NULL,
    CONSTRAINT warehouse_zones_type_check CHECK ((type = ANY (ARRAY['rack'::text, 'floor'::text, 'staging'::text, 'inbound'::text, 'outbound'::text, 'aisle'::text, 'bay'::text, 'layer'::text, 'bin'::text])))
);


--
-- Name: warehouses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.warehouses (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    code character varying(255),
    type text DEFAULT 'branch'::text NOT NULL,
    location character varying(255),
    CONSTRAINT warehouses_type_check CHECK ((type = ANY (ARRAY['main'::text, 'branch'::text])))
);


--
-- Name: purchasing_capture_visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchasing_capture_visits (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    name character varying(200) NOT NULL,
    supplier_name character varying(200),
    notes text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    supplier_id uuid,
    purchase_batch_id uuid,
    batch_number character varying(120),
    supplier_invoice_number character varying(120),
    invoice_date date,
    currency character varying(8),
    exchange_rate numeric(15,4),
    pic_name character varying(150),
    region character varying(120),
    warehouse_id uuid,
    warehouse_name character varying(150),
    division_id uuid,
    division_name character varying(150),
    supplier_address character varying(500),
    supplier_contact character varying(150),
    supplier_phone character varying(60),
    supplier_city character varying(120),
    device_id uuid,
    app_version character varying(32),
    due_date date,
    purchase_type character varying(16),
    countries character varying(3)[],
    departure_date date,
    target_cbm numeric(18,6),
    CONSTRAINT purchasing_capture_visits_pkey PRIMARY KEY (id)
);

CREATE INDEX purchasing_capture_visits_user_id_updated_at_index
    ON public.purchasing_capture_visits USING btree (user_id, updated_at);
CREATE INDEX purchasing_capture_visits_supplier_id_index
    ON public.purchasing_capture_visits USING btree (supplier_id);
CREATE INDEX purchasing_capture_visits_purchase_batch_id_index
    ON public.purchasing_capture_visits USING btree (purchase_batch_id);


--
-- Name: purchasing_capture_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchasing_capture_items (
    id uuid NOT NULL,
    visit_id uuid NOT NULL,
    supplier_purchase_id uuid,
    product_id uuid,
    category_id uuid,
    code character varying(120),
    name character varying(250) NOT NULL,
    notes text,
    qty numeric(15,3) DEFAULT 1 NOT NULL,
    price_per_unit numeric(18,2) DEFAULT 0 NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    trade_name character varying(250),
    description text,
    type_id uuid,
    type_name character varying(150),
    unit character varying(32),
    variant_group character varying(250),
    variant_label character varying(120),
    variant_code character varying(120),
    length_mm numeric(12,3),
    width_mm numeric(12,3),
    height_mm numeric(12,3),
    diameter_mm numeric(12,3),
    shape character varying(16),
    measure_method character varying(16) DEFAULT 'photo'::character varying NOT NULL,
    currency character varying(8),
    discount numeric(18,2),
    mould_price numeric(18,2),
    mould_qty integer,
    shipping_cost numeric(18,2),
    forwarder character varying(150),
    reorder_code character varying(120),
    verification_status character varying(32),
    design_link text,
    measurement_status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    variant_id uuid,
    product_ref uuid,
    target_warehouse_id uuid,
    target_division_id uuid,
    master_data_request_id uuid,
    purchase_detail_id uuid,
    CONSTRAINT purchasing_capture_items_pkey PRIMARY KEY (id),
    CONSTRAINT purchasing_capture_items_measure_method_check CHECK (((measure_method)::text = ANY ((ARRAY['photo'::character varying, 'manual'::character varying])::text[]))),
    CONSTRAINT purchasing_capture_items_measurement_status_check CHECK (((measurement_status)::text = ANY ((ARRAY['pending'::character varying, 'completed'::character varying, 'not_required'::character varying])::text[])))
);

CREATE INDEX purchasing_capture_items_visit_id_updated_at_index
    ON public.purchasing_capture_items USING btree (visit_id, updated_at);
CREATE INDEX purchasing_capture_items_supplier_purchase_id_index
    ON public.purchasing_capture_items USING btree (supplier_purchase_id);
CREATE INDEX purchasing_capture_items_variant_group_index
    ON public.purchasing_capture_items USING btree (variant_group);
CREATE INDEX purchasing_capture_items_type_id_index
    ON public.purchasing_capture_items USING btree (type_id);


--
-- Name: purchasing_capture_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchasing_capture_photos (
    id uuid NOT NULL,
    item_id uuid NOT NULL,
    side character varying(255) NOT NULL,
    path character varying(500) NOT NULL,
    sha256 character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchasing_capture_photos_pkey PRIMARY KEY (id),
    CONSTRAINT purchasing_capture_photos_side_check CHECK (((side)::text = ANY ((ARRAY['front'::character varying, 'back'::character varying, 'left'::character varying, 'right'::character varying, 'top'::character varying, 'bottom'::character varying, 'documentation'::character varying, 'ruler'::character varying])::text[])))
);

CREATE INDEX purchasing_capture_photos_item_id_side_index
    ON public.purchasing_capture_photos USING btree (item_id, side);


--
-- Name: purchasing_capture_measurements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchasing_capture_measurements (
    id uuid NOT NULL,
    item_id uuid NOT NULL,
    photo_id uuid,
    kind character varying(32) NOT NULL,
    label character varying(100),
    points jsonb,
    reference jsonb,
    measured_mm numeric(12,3),
    corrected_mm numeric(12,3),
    quality character varying(32) DEFAULT 'manual'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    method character varying(32) DEFAULT 'reference'::character varying NOT NULL,
    CONSTRAINT purchasing_capture_measurements_pkey PRIMARY KEY (id)
);

CREATE INDEX purchasing_capture_measurements_item_id_index
    ON public.purchasing_capture_measurements USING btree (item_id);


--
-- Name: purchasing_capture_references; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchasing_capture_references (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    name character varying(120) NOT NULL,
    width_mm numeric(12,3) NOT NULL,
    height_mm numeric(12,3) NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchasing_capture_references_pkey PRIMARY KEY (id)
);

CREATE INDEX purchasing_capture_references_user_id_index
    ON public.purchasing_capture_references USING btree (user_id);


--
-- Name: purchase_capture_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_capture_links (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    visit_id uuid NOT NULL,
    client_mutation_id uuid NOT NULL,
    device_id uuid,
    status character varying(24) DEFAULT 'pending'::character varying NOT NULL,
    supplier_purchase_id uuid,
    purchase_batch_id uuid,
    supplier_id uuid,
    field_finalized_at timestamp with time zone,
    finalized_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    response jsonb,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchase_capture_links_pkey PRIMARY KEY (id),
    CONSTRAINT purchase_capture_links_visit_id_key UNIQUE (visit_id),
    CONSTRAINT purchase_capture_links_client_mutation_id_key UNIQUE (client_mutation_id),
    CONSTRAINT purchase_capture_links_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'pending_review'::character varying, 'finalized'::character varying, 'conflict'::character varying, 'failed'::character varying])::text[])))
);

CREATE INDEX purchase_capture_links_status_updated_at_index
    ON public.purchase_capture_links USING btree (status, updated_at);


--
-- Name: adonis_schema id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adonis_schema ALTER COLUMN id SET DEFAULT nextval('public.adonis_schema_id_seq'::regclass);


--
-- Name: adonis_schema adonis_schema_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adonis_schema
    ADD CONSTRAINT adonis_schema_pkey PRIMARY KEY (id);


--
-- Name: adonis_schema_versions adonis_schema_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adonis_schema_versions
    ADD CONSTRAINT adonis_schema_versions_pkey PRIMARY KEY (version);


--
-- Name: ai_purchase_items ai_purchase_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_purchase_items
    ADD CONSTRAINT ai_purchase_items_pkey PRIMARY KEY (id);


--
-- Name: calculation_inputs calculation_inputs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_inputs
    ADD CONSTRAINT calculation_inputs_pkey PRIMARY KEY (id);


--
-- Name: calculation_item_results calculation_item_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_item_results
    ADD CONSTRAINT calculation_item_results_pkey PRIMARY KEY (id);


--
-- Name: calculation_items calculation_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_items
    ADD CONSTRAINT calculation_items_pkey PRIMARY KEY (id);


--
-- Name: calculation_operands calculation_operands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_operands
    ADD CONSTRAINT calculation_operands_pkey PRIMARY KEY (id);


--
-- Name: calculation_results calculation_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_results
    ADD CONSTRAINT calculation_results_pkey PRIMARY KEY (id);


--
-- Name: calculation_templates calculation_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_templates
    ADD CONSTRAINT calculation_templates_pkey PRIMARY KEY (id);


--
-- Name: component_consumptions component_consumptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_consumptions
    ADD CONSTRAINT component_consumptions_pkey PRIMARY KEY (id);


--
-- Name: component_stock_lots component_stock_lots_inbound_component_receipt_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_inbound_component_receipt_id_unique UNIQUE (inbound_component_receipt_id);


--
-- Name: component_stock_lots component_stock_lots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_pkey PRIMARY KEY (id);


--
-- Name: component_stock_movements component_stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_pkey PRIMARY KEY (id);


--
-- Name: divisions divisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.divisions
    ADD CONSTRAINT divisions_pkey PRIMARY KEY (id);


--
-- Name: images images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.images
    ADD CONSTRAINT images_pkey PRIMARY KEY (id);


--
-- Name: inbound_component_receipts inbound_component_receipts_inbound_item_id_purchase_detail_comp; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_component_receipts
    ADD CONSTRAINT inbound_component_receipts_inbound_item_id_purchase_detail_comp UNIQUE (inbound_item_id, purchase_detail_component_id);


--
-- Name: inbound_component_receipts inbound_component_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_component_receipts
    ADD CONSTRAINT inbound_component_receipts_pkey PRIMARY KEY (id);


--
-- Name: inbound_items inbound_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_items
    ADD CONSTRAINT inbound_items_pkey PRIMARY KEY (id);


--
-- Name: inbounds inbounds_inbound_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbounds
    ADD CONSTRAINT inbounds_inbound_number_unique UNIQUE (inbound_number);


--
-- Name: inbounds inbounds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbounds
    ADD CONSTRAINT inbounds_pkey PRIMARY KEY (id);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: marking_code_daily_counters marking_code_daily_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_daily_counters
    ADD CONSTRAINT marking_code_daily_counters_pkey PRIMARY KEY (purchase_date);


--
-- Name: marking_code_details marking_code_details_marking_code_id_purchase_detail_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_marking_code_id_purchase_detail_id_unique UNIQUE (marking_code_id, purchase_detail_id);


--
-- Name: marking_code_details marking_code_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_pkey PRIMARY KEY (id);


--
-- Name: marking_codes marking_codes_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_code_unique UNIQUE (code);


--
-- Name: marking_codes marking_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_pkey PRIMARY KEY (id);


--
-- Name: marking_codes marking_codes_purchase_date_running_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_purchase_date_running_number_unique UNIQUE (purchase_date, running_number);


--
-- Name: outbound_item_units outbound_item_units_outbound_item_id_stock_unit_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_outbound_item_id_stock_unit_id_unique UNIQUE (outbound_item_id, stock_unit_id);


--
-- Name: outbound_item_units outbound_item_units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_pkey PRIMARY KEY (id);


--
-- Name: outbound_item_units outbound_item_units_stock_unit_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_stock_unit_id_unique UNIQUE (stock_unit_id);


--
-- Name: outbound_items outbound_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_items
    ADD CONSTRAINT outbound_items_pkey PRIMARY KEY (id);


--
-- Name: outbounds outbounds_outbound_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_outbound_number_unique UNIQUE (outbound_number);


--
-- Name: outbounds outbounds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_pkey PRIMARY KEY (id);


--
-- Name: persons persons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons
    ADD CONSTRAINT persons_pkey PRIMARY KEY (id);


--
-- Name: product_categories product_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_categories
    ADD CONSTRAINT product_categories_pkey PRIMARY KEY (id);


--
-- Name: product_components product_components_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_components
    ADD CONSTRAINT product_components_pkey PRIMARY KEY (id);


--
-- Name: product_components product_components_product_id_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_components
    ADD CONSTRAINT product_components_product_id_code_unique UNIQUE (product_id, code);


--
-- Name: product_types product_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_types
    ADD CONSTRAINT product_types_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: purchase_audit_events purchase_audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_audit_events
    ADD CONSTRAINT purchase_audit_events_pkey PRIMARY KEY (id);


--
-- Name: purchase_batches purchase_batches_batch_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_batches
    ADD CONSTRAINT purchase_batches_batch_number_unique UNIQUE (batch_number);


--
-- Name: purchase_batches purchase_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_batches
    ADD CONSTRAINT purchase_batches_pkey PRIMARY KEY (id);


--
-- Name: purchase_detail_components purchase_detail_components_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_components
    ADD CONSTRAINT purchase_detail_components_pkey PRIMARY KEY (id);


--
-- Name: purchase_detail_components purchase_detail_components_purchase_detail_id_component_code_un; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_components
    ADD CONSTRAINT purchase_detail_components_purchase_detail_id_component_code_un UNIQUE (purchase_detail_id, component_code);


--
-- Name: purchase_detail_movements purchase_detail_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_movements
    ADD CONSTRAINT purchase_detail_movements_pkey PRIMARY KEY (id);


--
-- Name: purchase_details purchase_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_pkey PRIMARY KEY (id);


--
-- Name: purchase_invoice_details purchase_invoice_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoice_details
    ADD CONSTRAINT purchase_invoice_details_pkey PRIMARY KEY (id);


--
-- Name: purchase_invoices purchase_invoices_invoice_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoices
    ADD CONSTRAINT purchase_invoices_invoice_number_unique UNIQUE (invoice_number);


--
-- Name: purchase_invoices purchase_invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoices
    ADD CONSTRAINT purchase_invoices_pkey PRIMARY KEY (id);


--
-- Name: purchase_master_data_requests purchase_master_data_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_master_data_requests
    ADD CONSTRAINT purchase_master_data_requests_pkey PRIMARY KEY (id);


--
-- Name: purchase_payments purchase_payments_payment_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_payments
    ADD CONSTRAINT purchase_payments_payment_number_unique UNIQUE (payment_number);


--
-- Name: purchase_payments purchase_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_payments
    ADD CONSTRAINT purchase_payments_pkey PRIMARY KEY (id);


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_pkey PRIMARY KEY (id);


--
-- Name: purchase_reconciliation_runs purchase_reconciliation_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_runs
    ADD CONSTRAINT purchase_reconciliation_runs_pkey PRIMARY KEY (id);


--
-- Name: purchase_request_items purchase_request_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_request_items
    ADD CONSTRAINT purchase_request_items_pkey PRIMARY KEY (id);


--
-- Name: purchase_requests purchase_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_pkey PRIMARY KEY (id);


--
-- Name: purchase_requests purchase_requests_request_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_request_number_unique UNIQUE (request_number);


--
-- Name: purchases purchases_batch_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchases
    ADD CONSTRAINT purchases_batch_number_unique UNIQUE (batch_number);


--
-- Name: purchases purchases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchases
    ADD CONSTRAINT purchases_pkey PRIMARY KEY (id);


--
-- Name: purchases purchases_purchase_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchases
    ADD CONSTRAINT purchases_purchase_number_unique UNIQUE (purchase_number);


--
-- Name: qc qc_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc
    ADD CONSTRAINT qc_pkey PRIMARY KEY (id);


--
-- Name: qc_records qc_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc_records
    ADD CONSTRAINT qc_records_pkey PRIMARY KEY (id);


--
-- Name: stock_bundles stock_bundles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_pkey PRIMARY KEY (id);


--
-- Name: stock_bundles stock_bundles_qr_value_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_qr_value_unique UNIQUE (qr_value);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: stock_transfer_items stock_transfer_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_pkey PRIMARY KEY (id);


--
-- Name: stock_transfers stock_transfers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_pkey PRIMARY KEY (id);


--
-- Name: stock_units stock_units_inbound_item_id_piece_no_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_inbound_item_id_piece_no_unique UNIQUE (inbound_item_id, piece_no);


--
-- Name: stock_units stock_units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_pkey PRIMARY KEY (id);


--
-- Name: stock_units stock_units_qr_value_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_qr_value_unique UNIQUE (qr_value);


--
-- Name: stocks stocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stocks
    ADD CONSTRAINT stocks_pkey PRIMARY KEY (product_id, warehouse_location_id);


--
-- Name: storage_session_items storage_session_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_pkey PRIMARY KEY (id);


--
-- Name: storage_session_items storage_session_items_storage_session_id_stock_unit_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_storage_session_id_stock_unit_id_unique UNIQUE (storage_session_id, stock_unit_id);


--
-- Name: storage_sessions storage_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_pkey PRIMARY KEY (id);


--
-- Name: storage_sessions storage_sessions_session_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_session_number_unique UNIQUE (session_number);


--
-- Name: supplier_contacts supplier_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_contacts
    ADD CONSTRAINT supplier_contacts_pkey PRIMARY KEY (id);


--
-- Name: supplier_purchase_attachments supplier_purchase_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_attachments
    ADD CONSTRAINT supplier_purchase_attachments_pkey PRIMARY KEY (id);


--
-- Name: supplier_purchase_items supplier_purchase_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_pkey PRIMARY KEY (id);


--
-- Name: supplier_purchases supplier_purchases_internal_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchases
    ADD CONSTRAINT supplier_purchases_internal_number_unique UNIQUE (internal_number);


--
-- Name: supplier_purchases supplier_purchases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchases
    ADD CONSTRAINT supplier_purchases_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: product_units units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_units
    ADD CONSTRAINT units_pkey PRIMARY KEY (id);


--
-- Name: users users_email_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (username);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: warehouse_floor_plans warehouse_floor_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_floor_plans
    ADD CONSTRAINT warehouse_floor_plans_pkey PRIMARY KEY (id);


--
-- Name: warehouse_floor_plans warehouse_floor_plans_warehouse_id_floor_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_floor_plans
    ADD CONSTRAINT warehouse_floor_plans_warehouse_id_floor_number_unique UNIQUE (warehouse_id, floor_number);


--
-- Name: warehouse_locations warehouse_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_locations
    ADD CONSTRAINT warehouse_locations_pkey PRIMARY KEY (id);


--
-- Name: warehouse_locations warehouse_locations_zone_id_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_locations
    ADD CONSTRAINT warehouse_locations_zone_id_code_unique UNIQUE (zone_id, code);


--
-- Name: warehouse_zones warehouse_zones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_zones
    ADD CONSTRAINT warehouse_zones_pkey PRIMARY KEY (id);


--
-- Name: warehouses warehouses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouses
    ADD CONSTRAINT warehouses_pkey PRIMARY KEY (id);


--
-- Name: ai_purchase_items_status_next_attempt_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_purchase_items_status_next_attempt_at_index ON public.ai_purchase_items USING btree (status, next_attempt_at);


--
-- Name: ai_purchase_items_supplier_purchase_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_purchase_items_supplier_purchase_id_index ON public.ai_purchase_items USING btree (supplier_purchase_id);


--
-- Name: component_consumptions_completion_inbound_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_consumptions_completion_inbound_item_id_index ON public.component_consumptions USING btree (completion_inbound_item_id);


--
-- Name: component_consumptions_purchase_detail_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_consumptions_purchase_detail_component_id_index ON public.component_consumptions USING btree (purchase_detail_component_id);


--
-- Name: component_consumptions_source_receipt_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_consumptions_source_receipt_id_index ON public.component_consumptions USING btree (source_receipt_id);


--
-- Name: component_stock_lots_product_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_lots_product_component_id_index ON public.component_stock_lots USING btree (product_component_id);


--
-- Name: component_stock_lots_purchase_detail_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_lots_purchase_detail_component_id_index ON public.component_stock_lots USING btree (purchase_detail_component_id);


--
-- Name: component_stock_lots_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_lots_warehouse_id_index ON public.component_stock_lots USING btree (warehouse_id);


--
-- Name: component_stock_lots_warehouse_location_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_lots_warehouse_location_id_index ON public.component_stock_lots USING btree (warehouse_location_id);


--
-- Name: component_stock_movements_component_stock_lot_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_component_stock_lot_id_index ON public.component_stock_movements USING btree (component_stock_lot_id);


--
-- Name: component_stock_movements_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_created_at_index ON public.component_stock_movements USING btree (created_at);


--
-- Name: component_stock_movements_movement_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_movement_type_index ON public.component_stock_movements USING btree (movement_type);


--
-- Name: component_stock_movements_product_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_product_component_id_index ON public.component_stock_movements USING btree (product_component_id);


--
-- Name: component_stock_movements_purchase_detail_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_purchase_detail_component_id_index ON public.component_stock_movements USING btree (purchase_detail_component_id);


--
-- Name: component_stock_movements_warehouse_id_warehouse_location_id_in; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX component_stock_movements_warehouse_id_warehouse_location_id_in ON public.component_stock_movements USING btree (warehouse_id, warehouse_location_id);


--
-- Name: idx_images_owner_primary; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_images_owner_primary ON public.images USING btree (owner_id, is_primary);


--
-- Name: idx_inbounds_received_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inbounds_received_at ON public.inbounds USING btree (received_at DESC);


--
-- Name: idx_mcd_purchase_detail; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mcd_purchase_detail ON public.marking_code_details USING btree (purchase_detail_id);


--
-- Name: idx_outbounds_shipped_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_outbounds_shipped_at ON public.outbounds USING btree (shipped_at DESC);


--
-- Name: idx_pdm_detail_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pdm_detail_date ON public.purchase_detail_movements USING btree (purchase_detail_id, date DESC, created_at DESC);


--
-- Name: idx_pri_fullfilled_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pri_fullfilled_by ON public.purchase_request_items USING btree (fullfilled_by_purchase_detail_id);


--
-- Name: idx_products_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_category ON public.products USING btree (category_id);


--
-- Name: idx_products_code_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_code_trgm ON public.products USING gin (code public.gin_trgm_ops);


--
-- Name: idx_products_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_name_trgm ON public.products USING gin (name public.gin_trgm_ops);


--
-- Name: idx_products_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_type ON public.products USING btree (type_id);


--
-- Name: idx_products_unit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_unit ON public.products USING btree (unit_id);


--
-- Name: idx_purchases_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchases_created_at ON public.purchases USING btree (created_at DESC);


--
-- Name: idx_stock_movements_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_created_at ON public.stock_movements USING btree (created_at DESC);


--
-- Name: idx_stock_movements_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_ref ON public.stock_movements USING btree (reference_type, reference_id);


--
-- Name: idx_stock_movements_warehouse_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_warehouse_type ON public.stock_movements USING btree (warehouse_id, movement_type);


--
-- Name: idx_stocks_location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stocks_location ON public.stocks USING btree (warehouse_location_id);


--
-- Name: idx_stocks_warehouse; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stocks_warehouse ON public.stocks USING btree (warehouse_id);


--
-- Name: idx_supplier_purchases_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_purchases_created_at ON public.supplier_purchases USING btree (created_at DESC);


--
-- Name: images_owner_type_owner_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX images_owner_type_owner_id_index ON public.images USING btree (owner_type, owner_id);


--
-- Name: images_unique_product_required_role; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX images_unique_product_required_role ON public.images USING btree (owner_type, owner_id, role) WHERE (((owner_type)::text = 'product'::text) AND (role = ANY (ARRAY['front'::text, 'side'::text])));


--
-- Name: inbound_component_receipts_inbound_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbound_component_receipts_inbound_item_id_index ON public.inbound_component_receipts USING btree (inbound_item_id);


--
-- Name: inbound_component_receipts_purchase_detail_component_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbound_component_receipts_purchase_detail_component_id_index ON public.inbound_component_receipts USING btree (purchase_detail_component_id);


--
-- Name: inbound_items_inbound_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbound_items_inbound_id_index ON public.inbound_items USING btree (inbound_id);


--
-- Name: inbound_items_purchase_detail_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbound_items_purchase_detail_id_index ON public.inbound_items USING btree (purchase_detail_id);


--
-- Name: inbounds_received_by_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbounds_received_by_index ON public.inbounds USING btree (received_by);


--
-- Name: inbounds_source_type_source_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbounds_source_type_source_id_index ON public.inbounds USING btree (source_type, source_id);


--
-- Name: inbounds_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbounds_warehouse_id_index ON public.inbounds USING btree (warehouse_id);


--
-- Name: marking_codes_supplier_id_running_number_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX marking_codes_supplier_id_running_number_index ON public.marking_codes USING btree (supplier_id, running_number);


--
-- Name: outbound_item_units_outbound_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_item_units_outbound_item_id_index ON public.outbound_item_units USING btree (outbound_item_id);


--
-- Name: outbound_item_units_outbound_item_id_scan_group_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_item_units_outbound_item_id_scan_group_id_index ON public.outbound_item_units USING btree (outbound_item_id, scan_group_id);


--
-- Name: outbound_item_units_qr_value_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_item_units_qr_value_index ON public.outbound_item_units USING btree (qr_value);


--
-- Name: outbound_item_units_scanned_bundle_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_item_units_scanned_bundle_id_index ON public.outbound_item_units USING btree (scanned_bundle_id);


--
-- Name: outbound_items_outbound_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_items_outbound_id_index ON public.outbound_items USING btree (outbound_id);


--
-- Name: outbound_items_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_items_product_id_index ON public.outbound_items USING btree (product_id);


--
-- Name: outbound_items_purchase_request_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_items_purchase_request_item_id_index ON public.outbound_items USING btree (purchase_request_item_id);


--
-- Name: outbounds_destination_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbounds_destination_warehouse_id_index ON public.outbounds USING btree (destination_warehouse_id);


--
-- Name: outbounds_purchase_request_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbounds_purchase_request_id_index ON public.outbounds USING btree (purchase_request_id);


--
-- Name: outbounds_source_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbounds_source_warehouse_id_index ON public.outbounds USING btree (source_warehouse_id);


--
-- Name: outbounds_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbounds_status_index ON public.outbounds USING btree (status);


--
-- Name: product_components_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_components_product_id_index ON public.product_components USING btree (product_id);


--
-- Name: purchase_audit_events_action_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_audit_events_action_index ON public.purchase_audit_events USING btree (action);


--
-- Name: purchase_audit_events_actor_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_audit_events_actor_user_id_index ON public.purchase_audit_events USING btree (actor_user_id);


--
-- Name: purchase_audit_events_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_audit_events_created_at_index ON public.purchase_audit_events USING btree (created_at);


--
-- Name: purchase_audit_events_resource_type_resource_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_audit_events_resource_type_resource_id_index ON public.purchase_audit_events USING btree (resource_type, resource_id);


--
-- Name: purchase_detail_components_purchase_detail_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_detail_components_purchase_detail_id_index ON public.purchase_detail_components USING btree (purchase_detail_id);


--
-- Name: purchase_details_purchase_id_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_details_purchase_id_product_id_index ON public.purchase_details USING btree (purchase_id, product_id);


--
-- Name: purchase_details_supplier_purchase_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_details_supplier_purchase_id_index ON public.purchase_details USING btree (supplier_purchase_id);


--
-- Name: purchase_master_data_requests_request_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_master_data_requests_request_type_index ON public.purchase_master_data_requests USING btree (request_type);


--
-- Name: purchase_master_data_requests_requested_by_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_master_data_requests_requested_by_index ON public.purchase_master_data_requests USING btree (requested_by);


--
-- Name: purchase_master_data_requests_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_master_data_requests_status_index ON public.purchase_master_data_requests USING btree (status);


--
-- Name: purchase_payments_supplier_purchase_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_payments_supplier_purchase_id_index ON public.purchase_payments USING btree (supplier_purchase_id);


--
-- Name: purchase_reconciliation_exceptions_exception_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_exceptions_exception_type_index ON public.purchase_reconciliation_exceptions USING btree (exception_type);


--
-- Name: purchase_reconciliation_exceptions_purchase_detail_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_exceptions_purchase_detail_id_index ON public.purchase_reconciliation_exceptions USING btree (purchase_detail_id);


--
-- Name: purchase_reconciliation_exceptions_run_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_exceptions_run_id_index ON public.purchase_reconciliation_exceptions USING btree (run_id);


--
-- Name: purchase_reconciliation_exceptions_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_exceptions_status_index ON public.purchase_reconciliation_exceptions USING btree (status);


--
-- Name: purchase_reconciliation_exceptions_unresolved_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX purchase_reconciliation_exceptions_unresolved_unique ON public.purchase_reconciliation_exceptions USING btree (purchase_detail_id, exception_type) WHERE ((status)::text = ANY ((ARRAY['open'::character varying, 'acknowledged'::character varying])::text[]));


--
-- Name: purchase_reconciliation_runs_run_date_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_runs_run_date_index ON public.purchase_reconciliation_runs USING btree (run_date);


--
-- Name: purchase_reconciliation_runs_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_reconciliation_runs_status_index ON public.purchase_reconciliation_runs USING btree (status);


--
-- Name: purchase_request_items_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_request_items_product_id_index ON public.purchase_request_items USING btree (product_id);


--
-- Name: purchase_request_items_purchase_request_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_request_items_purchase_request_id_index ON public.purchase_request_items USING btree (purchase_request_id);


--
-- Name: purchase_requests_requester_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_requests_requester_warehouse_id_index ON public.purchase_requests USING btree (requester_warehouse_id);


--
-- Name: purchase_requests_source_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_requests_source_warehouse_id_index ON public.purchase_requests USING btree (source_warehouse_id);


--
-- Name: purchase_requests_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX purchase_requests_status_index ON public.purchase_requests USING btree (status);


--
-- Name: stock_bundles_inbound_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_bundles_inbound_item_id_index ON public.stock_bundles USING btree (inbound_item_id);


--
-- Name: stock_bundles_parent_bundle_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_bundles_parent_bundle_id_index ON public.stock_bundles USING btree (parent_bundle_id);


--
-- Name: stock_bundles_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_bundles_status_index ON public.stock_bundles USING btree (status);


--
-- Name: stock_movements_created_by_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_created_by_index ON public.stock_movements USING btree (created_by);


--
-- Name: stock_movements_from_location_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_from_location_id_index ON public.stock_movements USING btree (from_location_id);


--
-- Name: stock_movements_product_id_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_product_id_warehouse_id_index ON public.stock_movements USING btree (product_id, warehouse_id);


--
-- Name: stock_movements_to_location_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_to_location_id_index ON public.stock_movements USING btree (to_location_id);


--
-- Name: stock_transfer_items_stock_transfer_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_transfer_items_stock_transfer_id_index ON public.stock_transfer_items USING btree (stock_transfer_id);


--
-- Name: stock_units_bundle_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_bundle_id_index ON public.stock_units USING btree (bundle_id);


--
-- Name: stock_units_inbound_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_inbound_item_id_index ON public.stock_units USING btree (inbound_item_id);


--
-- Name: stock_units_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_product_id_index ON public.stock_units USING btree (product_id);


--
-- Name: stock_units_purchase_detail_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_purchase_detail_id_index ON public.stock_units USING btree (purchase_detail_id);


--
-- Name: stock_units_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_status_index ON public.stock_units USING btree (status);


--
-- Name: stock_units_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_warehouse_id_index ON public.stock_units USING btree (warehouse_id);


--
-- Name: stock_units_warehouse_location_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_units_warehouse_location_id_index ON public.stock_units USING btree (warehouse_location_id);


--
-- Name: storage_session_items_qr_value_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_session_items_qr_value_index ON public.storage_session_items USING btree (qr_value);


--
-- Name: storage_session_items_scanned_bundle_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_session_items_scanned_bundle_id_index ON public.storage_session_items USING btree (scanned_bundle_id);


--
-- Name: storage_session_items_stock_unit_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_session_items_stock_unit_id_index ON public.storage_session_items USING btree (stock_unit_id);


--
-- Name: storage_session_items_storage_session_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_session_items_storage_session_id_index ON public.storage_session_items USING btree (storage_session_id);


--
-- Name: storage_session_items_storage_session_id_scan_group_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_session_items_storage_session_id_scan_group_id_index ON public.storage_session_items USING btree (storage_session_id, scan_group_id);


--
-- Name: storage_sessions_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_sessions_status_index ON public.storage_sessions USING btree (status);


--
-- Name: storage_sessions_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_sessions_warehouse_id_index ON public.storage_sessions USING btree (warehouse_id);


--
-- Name: storage_sessions_warehouse_location_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_sessions_warehouse_location_id_index ON public.storage_sessions USING btree (warehouse_location_id);


--
-- Name: supplier_purchase_attachments_supplier_purchase_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchase_attachments_supplier_purchase_id_index ON public.supplier_purchase_attachments USING btree (supplier_purchase_id);


--
-- Name: supplier_purchase_items_product_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchase_items_product_id_index ON public.supplier_purchase_items USING btree (product_id);


--
-- Name: supplier_purchase_items_supplier_purchase_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchase_items_supplier_purchase_id_index ON public.supplier_purchase_items USING btree (supplier_purchase_id);


--
-- Name: supplier_purchases_purchase_batch_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchases_purchase_batch_id_index ON public.supplier_purchases USING btree (purchase_batch_id);


--
-- Name: supplier_purchases_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchases_status_index ON public.supplier_purchases USING btree (status);


--
-- Name: supplier_purchases_supplier_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_purchases_supplier_id_index ON public.supplier_purchases USING btree (supplier_id);


--
-- Name: warehouse_floor_plans_warehouse_id_floor_number_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX warehouse_floor_plans_warehouse_id_floor_number_index ON public.warehouse_floor_plans USING btree (warehouse_id, floor_number);


--
-- Name: warehouse_locations_zone_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX warehouse_locations_zone_id_index ON public.warehouse_locations USING btree (zone_id);


--
-- Name: warehouse_zones_warehouse_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX warehouse_zones_warehouse_id_index ON public.warehouse_zones USING btree (warehouse_id);


--
-- Name: ai_purchase_items ai_purchase_items_front_image_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_purchase_items
    ADD CONSTRAINT ai_purchase_items_front_image_id_foreign FOREIGN KEY (front_image_id) REFERENCES public.images(id) ON DELETE SET NULL;


--
-- Name: ai_purchase_items ai_purchase_items_selected_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_purchase_items
    ADD CONSTRAINT ai_purchase_items_selected_product_id_foreign FOREIGN KEY (selected_product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: ai_purchase_items ai_purchase_items_side_image_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_purchase_items
    ADD CONSTRAINT ai_purchase_items_side_image_id_foreign FOREIGN KEY (side_image_id) REFERENCES public.images(id) ON DELETE SET NULL;


--
-- Name: ai_purchase_items ai_purchase_items_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_purchase_items
    ADD CONSTRAINT ai_purchase_items_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE CASCADE;


--
-- Name: calculation_inputs calculation_inputs_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_inputs
    ADD CONSTRAINT calculation_inputs_item_id_foreign FOREIGN KEY (item_id) REFERENCES public.calculation_items(id) ON DELETE CASCADE;


--
-- Name: calculation_item_results calculation_item_results_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_item_results
    ADD CONSTRAINT calculation_item_results_item_id_foreign FOREIGN KEY (item_id) REFERENCES public.calculation_items(id) ON DELETE CASCADE;


--
-- Name: calculation_items calculation_items_template_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_items
    ADD CONSTRAINT calculation_items_template_id_foreign FOREIGN KEY (template_id) REFERENCES public.calculation_templates(id) ON DELETE CASCADE;


--
-- Name: calculation_items calculation_items_template_ref_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_items
    ADD CONSTRAINT calculation_items_template_ref_id_foreign FOREIGN KEY (template_ref_id) REFERENCES public.calculation_templates(id);


--
-- Name: calculation_operands calculation_operands_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_operands
    ADD CONSTRAINT calculation_operands_item_id_foreign FOREIGN KEY (item_id) REFERENCES public.calculation_items(id) ON DELETE CASCADE;


--
-- Name: calculation_results calculation_results_template_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calculation_results
    ADD CONSTRAINT calculation_results_template_id_foreign FOREIGN KEY (template_id) REFERENCES public.calculation_templates(id);


--
-- Name: component_consumptions component_consumptions_completion_inbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_consumptions
    ADD CONSTRAINT component_consumptions_completion_inbound_item_id_foreign FOREIGN KEY (completion_inbound_item_id) REFERENCES public.inbound_items(id) ON DELETE SET NULL;


--
-- Name: component_consumptions component_consumptions_purchase_detail_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_consumptions
    ADD CONSTRAINT component_consumptions_purchase_detail_component_id_foreign FOREIGN KEY (purchase_detail_component_id) REFERENCES public.purchase_detail_components(id) ON DELETE RESTRICT;


--
-- Name: component_consumptions component_consumptions_source_receipt_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_consumptions
    ADD CONSTRAINT component_consumptions_source_receipt_id_foreign FOREIGN KEY (source_receipt_id) REFERENCES public.inbound_component_receipts(id) ON DELETE CASCADE;


--
-- Name: component_stock_lots component_stock_lots_inbound_component_receipt_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_inbound_component_receipt_id_foreign FOREIGN KEY (inbound_component_receipt_id) REFERENCES public.inbound_component_receipts(id) ON DELETE RESTRICT;


--
-- Name: component_stock_lots component_stock_lots_product_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_product_component_id_foreign FOREIGN KEY (product_component_id) REFERENCES public.product_components(id) ON DELETE SET NULL;


--
-- Name: component_stock_lots component_stock_lots_purchase_detail_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_purchase_detail_component_id_foreign FOREIGN KEY (purchase_detail_component_id) REFERENCES public.purchase_detail_components(id) ON DELETE RESTRICT;


--
-- Name: component_stock_lots component_stock_lots_stored_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_stored_by_foreign FOREIGN KEY (stored_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: component_stock_lots component_stock_lots_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: component_stock_lots component_stock_lots_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_lots
    ADD CONSTRAINT component_stock_lots_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT;


--
-- Name: component_stock_movements component_stock_movements_component_stock_lot_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_component_stock_lot_id_foreign FOREIGN KEY (component_stock_lot_id) REFERENCES public.component_stock_lots(id) ON DELETE SET NULL;


--
-- Name: component_stock_movements component_stock_movements_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: component_stock_movements component_stock_movements_product_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_product_component_id_foreign FOREIGN KEY (product_component_id) REFERENCES public.product_components(id) ON DELETE SET NULL;


--
-- Name: component_stock_movements component_stock_movements_purchase_detail_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_purchase_detail_component_id_foreign FOREIGN KEY (purchase_detail_component_id) REFERENCES public.purchase_detail_components(id) ON DELETE RESTRICT;


--
-- Name: component_stock_movements component_stock_movements_reference_inbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_reference_inbound_item_id_foreign FOREIGN KEY (reference_inbound_item_id) REFERENCES public.inbound_items(id) ON DELETE SET NULL;


--
-- Name: component_stock_movements component_stock_movements_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: component_stock_movements component_stock_movements_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.component_stock_movements
    ADD CONSTRAINT component_stock_movements_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT;


--
-- Name: inbound_component_receipts inbound_component_receipts_inbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_component_receipts
    ADD CONSTRAINT inbound_component_receipts_inbound_item_id_foreign FOREIGN KEY (inbound_item_id) REFERENCES public.inbound_items(id) ON DELETE CASCADE;


--
-- Name: inbound_component_receipts inbound_component_receipts_purchase_detail_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_component_receipts
    ADD CONSTRAINT inbound_component_receipts_purchase_detail_component_id_foreign FOREIGN KEY (purchase_detail_component_id) REFERENCES public.purchase_detail_components(id) ON DELETE RESTRICT;


--
-- Name: inbound_items inbound_items_inbound_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_items
    ADD CONSTRAINT inbound_items_inbound_id_foreign FOREIGN KEY (inbound_id) REFERENCES public.inbounds(id) ON DELETE CASCADE;


--
-- Name: inbound_items inbound_items_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbound_items
    ADD CONSTRAINT inbound_items_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id);


--
-- Name: inbounds inbounds_received_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbounds
    ADD CONSTRAINT inbounds_received_by_foreign FOREIGN KEY (received_by) REFERENCES public.users(id);


--
-- Name: inbounds inbounds_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbounds
    ADD CONSTRAINT inbounds_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id);


--
-- Name: marking_code_details marking_code_details_marking_code_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_marking_code_id_foreign FOREIGN KEY (marking_code_id) REFERENCES public.marking_codes(id) ON DELETE CASCADE;


--
-- Name: marking_code_details marking_code_details_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: marking_code_details marking_code_details_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: marking_code_details marking_code_details_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_code_details
    ADD CONSTRAINT marking_code_details_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: marking_codes marking_codes_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: marking_codes marking_codes_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_purchase_id_foreign FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE SET NULL;


--
-- Name: marking_codes marking_codes_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marking_codes
    ADD CONSTRAINT marking_codes_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: outbound_item_units outbound_item_units_outbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_outbound_item_id_foreign FOREIGN KEY (outbound_item_id) REFERENCES public.outbound_items(id) ON DELETE CASCADE;


--
-- Name: outbound_item_units outbound_item_units_scanned_bundle_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_scanned_bundle_id_foreign FOREIGN KEY (scanned_bundle_id) REFERENCES public.stock_bundles(id) ON DELETE SET NULL;


--
-- Name: outbound_item_units outbound_item_units_stock_unit_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_stock_unit_id_foreign FOREIGN KEY (stock_unit_id) REFERENCES public.stock_units(id) ON DELETE RESTRICT;


--
-- Name: outbound_item_units outbound_item_units_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_item_units
    ADD CONSTRAINT outbound_item_units_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE RESTRICT;


--
-- Name: outbound_items outbound_items_outbound_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_items
    ADD CONSTRAINT outbound_items_outbound_id_foreign FOREIGN KEY (outbound_id) REFERENCES public.outbounds(id) ON DELETE CASCADE;


--
-- Name: outbound_items outbound_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_items
    ADD CONSTRAINT outbound_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: outbound_items outbound_items_purchase_request_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbound_items
    ADD CONSTRAINT outbound_items_purchase_request_item_id_foreign FOREIGN KEY (purchase_request_item_id) REFERENCES public.purchase_request_items(id) ON DELETE SET NULL;


--
-- Name: outbounds outbounds_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: outbounds outbounds_destination_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_destination_warehouse_id_foreign FOREIGN KEY (destination_warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: outbounds outbounds_purchase_request_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_purchase_request_id_foreign FOREIGN KEY (purchase_request_id) REFERENCES public.purchase_requests(id) ON DELETE SET NULL;


--
-- Name: outbounds outbounds_shipped_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_shipped_by_foreign FOREIGN KEY (shipped_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: outbounds outbounds_source_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbounds
    ADD CONSTRAINT outbounds_source_warehouse_id_foreign FOREIGN KEY (source_warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: product_components product_components_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_components
    ADD CONSTRAINT product_components_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_category_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_foreign FOREIGN KEY (category_id) REFERENCES public.product_categories(id) ON DELETE RESTRICT;


--
-- Name: products products_type_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_type_id_foreign FOREIGN KEY (type_id) REFERENCES public.product_types(id) ON DELETE SET NULL;


--
-- Name: products products_unit_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_unit_id_foreign FOREIGN KEY (unit_id) REFERENCES public.product_units(id) ON DELETE SET NULL;


--
-- Name: purchase_audit_events purchase_audit_events_actor_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_audit_events
    ADD CONSTRAINT purchase_audit_events_actor_user_id_foreign FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_detail_components purchase_detail_components_product_component_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_components
    ADD CONSTRAINT purchase_detail_components_product_component_id_foreign FOREIGN KEY (product_component_id) REFERENCES public.product_components(id) ON DELETE SET NULL;


--
-- Name: purchase_detail_components purchase_detail_components_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_components
    ADD CONSTRAINT purchase_detail_components_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: purchase_detail_movements purchase_detail_movements_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_movements
    ADD CONSTRAINT purchase_detail_movements_location_id_foreign FOREIGN KEY (location_id) REFERENCES public.locations(id);


--
-- Name: purchase_detail_movements purchase_detail_movements_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_movements
    ADD CONSTRAINT purchase_detail_movements_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: purchase_details purchase_details_forwarder_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_forwarder_id_foreign FOREIGN KEY (forwarder_id) REFERENCES public.persons(id);


--
-- Name: purchase_details purchase_details_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: purchase_details purchase_details_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_purchase_id_foreign FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE CASCADE;


--
-- Name: purchase_details purchase_details_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);


--
-- Name: purchase_details purchase_details_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE CASCADE;

--
--
-- Name: purchase_detail_measurements purchase_detail_measurements_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_measurements
    ADD CONSTRAINT purchase_detail_measurements_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;

--
-- Name: purchase_detail_measurements purchase_detail_measurements_measured_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_detail_measurements
    ADD CONSTRAINT purchase_detail_measurements_measured_by_foreign FOREIGN KEY (measured_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_details purchase_details_target_division_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_target_division_id_foreign FOREIGN KEY (target_division_id) REFERENCES public.divisions(id);


--
-- Name: purchase_details purchase_details_target_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_target_warehouse_id_foreign FOREIGN KEY (target_warehouse_id) REFERENCES public.warehouses(id);


--
-- Name: purchase_invoice_details purchase_invoice_details_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoice_details
    ADD CONSTRAINT purchase_invoice_details_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: purchase_invoice_details purchase_invoice_details_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoice_details
    ADD CONSTRAINT purchase_invoice_details_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: purchase_invoice_details purchase_invoice_details_purchase_invoice_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoice_details
    ADD CONSTRAINT purchase_invoice_details_purchase_invoice_id_foreign FOREIGN KEY (purchase_invoice_id) REFERENCES public.purchase_invoices(id) ON DELETE CASCADE;


--
-- Name: purchase_invoices purchase_invoices_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoices
    ADD CONSTRAINT purchase_invoices_purchase_id_foreign FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE CASCADE;


--
-- Name: purchase_invoices purchase_invoices_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_invoices
    ADD CONSTRAINT purchase_invoices_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: purchase_master_data_requests purchase_master_data_requests_requested_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_master_data_requests
    ADD CONSTRAINT purchase_master_data_requests_requested_by_foreign FOREIGN KEY (requested_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_master_data_requests purchase_master_data_requests_reviewed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_master_data_requests
    ADD CONSTRAINT purchase_master_data_requests_reviewed_by_foreign FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_payments purchase_payments_purchase_invoice_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_payments
    ADD CONSTRAINT purchase_payments_purchase_invoice_id_foreign FOREIGN KEY (purchase_invoice_id) REFERENCES public.purchase_invoices(id) ON DELETE CASCADE;


--
-- Name: purchase_payments purchase_payments_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_payments
    ADD CONSTRAINT purchase_payments_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE CASCADE;


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_acknowledged_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_acknowledged_by_foreign FOREIGN KEY (acknowledged_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_owner_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_owner_user_id_foreign FOREIGN KEY (owner_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_resolved_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_resolved_by_foreign FOREIGN KEY (resolved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_reconciliation_exceptions purchase_reconciliation_exceptions_run_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_exceptions
    ADD CONSTRAINT purchase_reconciliation_exceptions_run_id_foreign FOREIGN KEY (run_id) REFERENCES public.purchase_reconciliation_runs(id) ON DELETE CASCADE;


--
-- Name: purchase_reconciliation_runs purchase_reconciliation_runs_started_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_reconciliation_runs
    ADD CONSTRAINT purchase_reconciliation_runs_started_by_foreign FOREIGN KEY (started_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_request_items purchase_request_items_fullfilled_by_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_request_items
    ADD CONSTRAINT purchase_request_items_fullfilled_by_purchase_detail_id_foreign FOREIGN KEY (fullfilled_by_purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE RESTRICT;


--
-- Name: purchase_request_items purchase_request_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_request_items
    ADD CONSTRAINT purchase_request_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;

--

--
-- Name: purchase_request_items purchase_request_items_purchase_request_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_request_items
    ADD CONSTRAINT purchase_request_items_purchase_request_id_foreign FOREIGN KEY (purchase_request_id) REFERENCES public.purchase_requests(id) ON DELETE CASCADE;


--
-- Name: purchase_requests purchase_requests_approved_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_approved_by_foreign FOREIGN KEY (approved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_requests purchase_requests_requested_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_requested_by_foreign FOREIGN KEY (requested_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_requests purchase_requests_requester_division_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_requester_division_id_foreign FOREIGN KEY (requester_division_id) REFERENCES public.divisions(id) ON DELETE RESTRICT;


--
-- Name: purchase_requests purchase_requests_requester_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_requester_warehouse_id_foreign FOREIGN KEY (requester_warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: purchase_requests purchase_requests_source_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_requests
    ADD CONSTRAINT purchase_requests_source_warehouse_id_foreign FOREIGN KEY (source_warehouse_id) REFERENCES public.warehouses(id) ON DELETE RESTRICT;


--
-- Name: qc qc_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc
    ADD CONSTRAINT qc_purchase_id_foreign FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE CASCADE;


--
-- Name: qc qc_qc_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc
    ADD CONSTRAINT qc_qc_by_foreign FOREIGN KEY (qc_by) REFERENCES public.persons(id);


--
-- Name: qc qc_qc_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc
    ADD CONSTRAINT qc_qc_location_id_foreign FOREIGN KEY (qc_location_id) REFERENCES public.locations(id);


--
-- Name: qc_records qc_records_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc_records
    ADD CONSTRAINT qc_records_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id);


--
-- Name: qc_records qc_records_qc_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.qc_records
    ADD CONSTRAINT qc_records_qc_id_foreign FOREIGN KEY (qc_id) REFERENCES public.qc(id) ON DELETE CASCADE;


--
-- Name: stock_bundles stock_bundles_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: stock_bundles stock_bundles_inbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_inbound_item_id_foreign FOREIGN KEY (inbound_item_id) REFERENCES public.inbound_items(id) ON DELETE RESTRICT;


--
-- Name: stock_bundles stock_bundles_parent_bundle_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_parent_bundle_id_foreign FOREIGN KEY (parent_bundle_id) REFERENCES public.stock_bundles(id) ON DELETE CASCADE;


--
-- Name: stock_bundles stock_bundles_retired_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_bundles
    ADD CONSTRAINT stock_bundles_retired_by_foreign FOREIGN KEY (retired_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_from_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_from_location_id_foreign FOREIGN KEY (from_location_id) REFERENCES public.warehouse_locations(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: stock_movements stock_movements_to_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_to_location_id_foreign FOREIGN KEY (to_location_id) REFERENCES public.warehouse_locations(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: stock_transfer_items stock_transfer_items_destination_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_destination_warehouse_id_foreign FOREIGN KEY (destination_warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: stock_transfer_items stock_transfer_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: stock_transfer_items stock_transfer_items_stock_transfer_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT stock_transfer_items_stock_transfer_id_foreign FOREIGN KEY (stock_transfer_id) REFERENCES public.stock_transfers(id) ON DELETE CASCADE;


--
-- Name: stock_transfers stock_transfers_from_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT stock_transfers_from_warehouse_id_foreign FOREIGN KEY (from_warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: stock_units stock_units_bundle_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_bundle_id_foreign FOREIGN KEY (bundle_id) REFERENCES public.stock_bundles(id) ON DELETE RESTRICT;


--
-- Name: stock_units stock_units_inbound_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_inbound_item_id_foreign FOREIGN KEY (inbound_item_id) REFERENCES public.inbound_items(id) ON DELETE CASCADE;


--
-- Name: stock_units stock_units_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: stock_units stock_units_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: stock_units stock_units_stored_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_stored_by_foreign FOREIGN KEY (stored_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: stock_units stock_units_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: stock_units stock_units_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_units
    ADD CONSTRAINT stock_units_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE SET NULL;


--
-- Name: stocks stocks_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stocks
    ADD CONSTRAINT stocks_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: stocks stocks_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stocks
    ADD CONSTRAINT stocks_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: stocks stocks_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stocks
    ADD CONSTRAINT stocks_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE CASCADE;


--
-- Name: storage_session_items storage_session_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: storage_session_items storage_session_items_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE CASCADE;


--
-- Name: storage_session_items storage_session_items_scanned_bundle_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_scanned_bundle_id_foreign FOREIGN KEY (scanned_bundle_id) REFERENCES public.stock_bundles(id) ON DELETE SET NULL;


--
-- Name: storage_session_items storage_session_items_stock_unit_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_stock_unit_id_foreign FOREIGN KEY (stock_unit_id) REFERENCES public.stock_units(id) ON DELETE CASCADE;


--
-- Name: storage_session_items storage_session_items_storage_session_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_session_items
    ADD CONSTRAINT storage_session_items_storage_session_id_foreign FOREIGN KEY (storage_session_id) REFERENCES public.storage_sessions(id) ON DELETE CASCADE;


--
-- Name: storage_sessions storage_sessions_started_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_started_by_foreign FOREIGN KEY (started_by) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: storage_sessions storage_sessions_submitted_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_submitted_by_foreign FOREIGN KEY (submitted_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: storage_sessions storage_sessions_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: storage_sessions storage_sessions_warehouse_location_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_sessions
    ADD CONSTRAINT storage_sessions_warehouse_location_id_foreign FOREIGN KEY (warehouse_location_id) REFERENCES public.warehouse_locations(id) ON DELETE CASCADE;


--
-- Name: supplier_contacts supplier_contacts_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_contacts
    ADD CONSTRAINT supplier_contacts_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE CASCADE;


--
-- Name: supplier_purchase_attachments supplier_purchase_attachments_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_attachments
    ADD CONSTRAINT supplier_purchase_attachments_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE CASCADE;


--
-- Name: supplier_purchase_items supplier_purchase_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: supplier_purchase_items supplier_purchase_items_purchase_request_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_purchase_request_item_id_foreign FOREIGN KEY (purchase_request_item_id) REFERENCES public.purchase_request_items(id) ON DELETE SET NULL;

--

--
-- Name: supplier_purchase_items supplier_purchase_items_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE CASCADE;


--
-- Name: supplier_purchase_items supplier_purchase_items_target_division_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_target_division_id_foreign FOREIGN KEY (target_division_id) REFERENCES public.divisions(id);


--
-- Name: supplier_purchase_items supplier_purchase_items_target_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_target_warehouse_id_foreign FOREIGN KEY (target_warehouse_id) REFERENCES public.warehouses(id);


--
-- Name: supplier_purchases supplier_purchases_purchase_batch_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchases
    ADD CONSTRAINT supplier_purchases_purchase_batch_id_foreign FOREIGN KEY (purchase_batch_id) REFERENCES public.purchase_batches(id) ON DELETE SET NULL;


--
-- Name: supplier_purchases supplier_purchases_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_purchases
    ADD CONSTRAINT supplier_purchases_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE RESTRICT;


--
-- Name: warehouse_floor_plans warehouse_floor_plans_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_floor_plans
    ADD CONSTRAINT warehouse_floor_plans_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: warehouse_locations warehouse_locations_zone_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_locations
    ADD CONSTRAINT warehouse_locations_zone_id_foreign FOREIGN KEY (zone_id) REFERENCES public.warehouse_zones(id) ON DELETE CASCADE;


--
-- Name: warehouse_zones warehouse_zones_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.warehouse_zones
    ADD CONSTRAINT warehouse_zones_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE CASCADE;


--
-- Name: purchasing_capture_visits purchasing_capture_visits_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_visits
    ADD CONSTRAINT purchasing_capture_visits_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: purchasing_capture_visits purchasing_capture_visits_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_visits
    ADD CONSTRAINT purchasing_capture_visits_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_visits purchasing_capture_visits_purchase_batch_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_visits
    ADD CONSTRAINT purchasing_capture_visits_purchase_batch_id_foreign FOREIGN KEY (purchase_batch_id) REFERENCES public.purchase_batches(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_visits purchasing_capture_visits_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_visits
    ADD CONSTRAINT purchasing_capture_visits_warehouse_id_foreign FOREIGN KEY (warehouse_id) REFERENCES public.warehouses(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_visits purchasing_capture_visits_division_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_visits
    ADD CONSTRAINT purchasing_capture_visits_division_id_foreign FOREIGN KEY (division_id) REFERENCES public.divisions(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_visit_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_visit_id_foreign FOREIGN KEY (visit_id) REFERENCES public.purchasing_capture_visits(id) ON DELETE CASCADE;


--
-- Name: purchasing_capture_items purchasing_capture_items_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_category_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_category_id_foreign FOREIGN KEY (category_id) REFERENCES public.product_categories(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_type_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_type_id_foreign FOREIGN KEY (type_id) REFERENCES public.product_types(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_target_warehouse_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_target_warehouse_id_foreign FOREIGN KEY (target_warehouse_id) REFERENCES public.warehouses(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_target_division_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_target_division_id_foreign FOREIGN KEY (target_division_id) REFERENCES public.divisions(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_photos purchasing_capture_photos_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_photos
    ADD CONSTRAINT purchasing_capture_photos_item_id_foreign FOREIGN KEY (item_id) REFERENCES public.purchasing_capture_items(id) ON DELETE CASCADE;


--
-- Name: purchasing_capture_measurements purchasing_capture_measurements_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_measurements
    ADD CONSTRAINT purchasing_capture_measurements_item_id_foreign FOREIGN KEY (item_id) REFERENCES public.purchasing_capture_items(id) ON DELETE CASCADE;


--
-- Name: purchasing_capture_measurements purchasing_capture_measurements_photo_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_measurements
    ADD CONSTRAINT purchasing_capture_measurements_photo_id_foreign FOREIGN KEY (photo_id) REFERENCES public.purchasing_capture_photos(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_references purchasing_capture_references_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_references
    ADD CONSTRAINT purchasing_capture_references_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: purchase_capture_links purchase_capture_links_visit_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_capture_links
    ADD CONSTRAINT purchase_capture_links_visit_id_foreign FOREIGN KEY (visit_id) REFERENCES public.purchasing_capture_visits(id) ON DELETE CASCADE;


--
-- Name: purchase_capture_links purchase_capture_links_supplier_purchase_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_capture_links
    ADD CONSTRAINT purchase_capture_links_supplier_purchase_id_foreign FOREIGN KEY (supplier_purchase_id) REFERENCES public.supplier_purchases(id) ON DELETE SET NULL;


--
-- Name: purchase_capture_links purchase_capture_links_purchase_batch_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_capture_links
    ADD CONSTRAINT purchase_capture_links_purchase_batch_id_foreign FOREIGN KEY (purchase_batch_id) REFERENCES public.purchase_batches(id) ON DELETE SET NULL;


--
-- Name: purchase_capture_links purchase_capture_links_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_capture_links
    ADD CONSTRAINT purchase_capture_links_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_master_data_request_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_master_data_request_id_foreign FOREIGN KEY (master_data_request_id) REFERENCES public.purchase_master_data_requests(id) ON DELETE SET NULL;


--
-- Name: purchasing_capture_items purchasing_capture_items_purchase_detail_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_purchase_detail_id_foreign FOREIGN KEY (purchase_detail_id) REFERENCES public.purchase_details(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--



--
-- Name: auth_access_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_access_tokens (
    id integer NOT NULL,
    tokenable_id uuid NOT NULL,
    type character varying(255) NOT NULL,
    name character varying(255),
    hash character varying(80) NOT NULL,
    abilities text NOT NULL,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    last_used_at timestamp with time zone,
    expires_at timestamp with time zone
);

--
-- Name: auth_access_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.auth_access_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: auth_access_tokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_access_tokens ALTER COLUMN id SET DEFAULT nextval('public.auth_access_tokens_id_seq'::regclass);

--
-- Name: auth_access_tokens auth_access_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_access_tokens
    ADD CONSTRAINT auth_access_tokens_pkey PRIMARY KEY (id);

--
-- Name: auth_access_tokens_hash_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_access_tokens_hash_index ON public.auth_access_tokens USING btree (hash);

--
-- Name: auth_access_tokens_tokenable_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_access_tokens_tokenable_index ON public.auth_access_tokens USING btree (tokenable_id, type);

--
-- Name: product_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_variants (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    product_id uuid NOT NULL,
    name character varying(120) NOT NULL,
    code character varying(120),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT product_variants_pkey PRIMARY KEY (id),
    CONSTRAINT product_variants_product_id_name_unique UNIQUE (product_id, name)
);

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.purchase_details
    ADD CONSTRAINT purchase_details_variant_id_foreign FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.purchase_request_items
    ADD CONSTRAINT purchase_request_items_variant_id_foreign FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.supplier_purchase_items
    ADD CONSTRAINT supplier_purchase_items_variant_id_foreign FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE INDEX product_variants_product_id_index ON public.product_variants USING btree (product_id);

-- Manual measurement + card-free documentation photos + product diameter.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS diameter_cm numeric(10,2) DEFAULT 0;

ALTER TABLE public.purchasing_capture_items ADD COLUMN IF NOT EXISTS shape character varying(16);
ALTER TABLE public.purchasing_capture_items ADD COLUMN IF NOT EXISTS measure_method character varying(16) DEFAULT 'photo'::character varying NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.purchasing_capture_items'::regclass
      AND conname = 'purchasing_capture_items_measure_method_check'
  ) THEN
    ALTER TABLE public.purchasing_capture_items
      ADD CONSTRAINT purchasing_capture_items_measure_method_check
      CHECK (((measure_method)::text = ANY ((ARRAY['photo'::character varying, 'manual'::character varying])::text[])));
  END IF;
END $$;

ALTER TABLE public.purchasing_capture_photos DROP CONSTRAINT IF EXISTS purchasing_capture_photos_side_check;
ALTER TABLE public.purchasing_capture_photos
  ADD CONSTRAINT purchasing_capture_photos_side_check
  CHECK (((side)::text = ANY ((ARRAY['front'::character varying, 'back'::character varying, 'left'::character varying, 'right'::character varying, 'top'::character varying, 'bottom'::character varying, 'documentation'::character varying, 'ruler'::character varying])::text[])));

ALTER TABLE public.purchasing_capture_items ADD COLUMN IF NOT EXISTS variant_id uuid;

ALTER TABLE ONLY public.purchasing_capture_items
    ADD CONSTRAINT purchasing_capture_items_variant_id_foreign FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE INDEX purchasing_capture_items_variant_id_index ON public.purchasing_capture_items USING btree (variant_id);
