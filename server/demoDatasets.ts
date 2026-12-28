import type { AnalysisCategory } from './types.ts';

export interface DemoDatasetDefinition {
  id: string;
  label: string;
  badge: string;
  fileName: string;
  category: AnalysisCategory;
  description: string;
  suggestedPrompt: string;
  csvContent: string;
}

export const DEMO_DATASETS: DemoDatasetDefinition[] = [
  {
    id: 'demo_sales_q1',
    label: 'Sales Q1 (Contains Duplicate IDs)',
    badge: 'Demo Data · Step 1',
    fileName: 'demo_sales_q1_duplicates.csv',
    category: 'sales',
    description:
      'Sample Q1 sales ledger containing 3 intentional duplicate transaction IDs (TXN-1002, TXN-1006, TXN-1010) to trigger error detection, reflection, and lesson storage.',
    suggestedPrompt:
      'Analyze this Q1 sales dataset, check for duplicate transactions, calculate total revenue, identify best-selling products, and flag any data quality risks.',
    csvContent: `transaction_id,date,product,region,quantity,revenue
TXN-1001,2026-01-05,Cloud Analytics Pro,North America,4,4800
TXN-1002,2026-01-12,Data Connector Suite,Europe,2,2400
TXN-1002,2026-01-12,Data Connector Suite,Europe,2,2400
TXN-1003,2026-01-20,Enterprise Seat Pack,North America,5,6250
TXN-1004,2026-02-03,Cloud Analytics Pro,APAC,3,3600
TXN-1005,2026-02-14,Edge Telemetry Node,Europe,6,3900
TXN-1006,2026-02-18,Enterprise Seat Pack,North America,4,5000
TXN-1006,2026-02-18,Enterprise Seat Pack,North America,4,5000
TXN-1007,2026-03-02,Data Connector Suite,LATAM,3,3600
TXN-1008,2026-03-09,Cloud Analytics Pro,Europe,5,6000
TXN-1009,2026-03-17,Automated ETL Module,North America,2,3200
TXN-1010,2026-03-22,Edge Telemetry Node,APAC,4,2600
TXN-1010,2026-03-22,Edge Telemetry Node,APAC,4,2600
TXN-1011,2026-03-28,Cloud Analytics Pro,North America,3,3600
TXN-1012,2026-03-30,Automated ETL Module,Europe,1,1600`,
  },
  {
    id: 'demo_sales_q2',
    label: 'Sales Q2 (Test Memory Reuse)',
    badge: 'Demo Data · Step 2',
    fileName: 'demo_sales_q2_validation.csv',
    category: 'sales',
    description:
      'A different Q2 sales dataset with 2 repeated transaction IDs (TXN-2004, TXN-2009) and currency formatting ($ symbols) to verify experience retrieval and measured improvement.',
    suggestedPrompt:
      'Analyze this Q2 sales dataset using previous lessons, validate transaction ID uniqueness before summing revenue, and evaluate monthly revenue trends.',
    csvContent: `transaction_id,date,product,region,quantity,revenue
TXN-2001,2026-04-04,Cloud Analytics Pro,North America,6,7200
TXN-2002,2026-04-11,Automated ETL Module,Europe,3,4800
TXN-2003,2026-04-21,Enterprise Seat Pack,APAC,4,5000
TXN-2004,2026-05-02,Cloud Analytics Pro,Europe,5,6000
TXN-2004,2026-05-02,Cloud Analytics Pro,Europe,5,6000
TXN-2005,2026-05-14,Edge Telemetry Node,North America,7,4550
TXN-2006,2026-05-24,Data Connector Suite,LATAM,3,3600
TXN-2007,2026-06-03,Enterprise Seat Pack,North America,5,6250
TXN-2008,2026-06-11,Automated ETL Module,APAC,2,3200
TXN-2009,2026-06-19,Data Connector Suite,Europe,4,4800
TXN-2009,2026-06-19,Data Connector Suite,Europe,4,4800
TXN-2010,2026-06-27,Cloud Analytics Pro,North America,4,4800`,
  },
  {
    id: 'demo_ecommerce',
    label: 'E-Commerce Orders (Sample)',
    badge: 'Demo Data',
    fileName: 'demo_ecommerce_orders.csv',
    category: 'ecommerce',
    description: 'Sample e-commerce order ledger with order status, product demand, and a repeated order ID.',
    suggestedPrompt:
      'Analyze order volume, average order value, order status distribution, and check for duplicate order IDs.',
    csvContent: `order_id,order_date,product,status,order_value,customer_segment
ORD-501,2026-08-02,Wireless ANC Headphones,Delivered,249,Returning
ORD-502,2026-08-05,Mechanical Keyboard,Delivered,179,New
ORD-503,2026-08-09,4K Studio Monitor,Shipped,699,Returning
ORD-504,2026-08-12,USB-C Dock Hub,Delivered,129,Returning
ORD-504,2026-08-12,USB-C Dock Hub,Delivered,129,Returning
ORD-505,2026-08-18,Ergonomic Chair,Cancelled,449,New
ORD-506,2026-09-01,Mechanical Keyboard,Delivered,179,Returning
ORD-507,2026-09-08,Wireless ANC Headphones,Pending,249,New
ORD-508,2026-09-14,4K Studio Monitor,Delivered,699,Returning
ORD-509,2026-09-22,Smart Desk Lamp,Delivered,89,New
ORD-510,2026-10-03,USB-C Dock Hub,Shipped,129,Returning
ORD-511,2026-10-12,Ergonomic Chair,Delivered,449,Returning`,
  },
  {
    id: 'demo_feedback',
    label: 'Customer Feedback (Sample)',
    badge: 'Demo Data',
    fileName: 'demo_customer_feedback.csv',
    category: 'customer_feedback',
    description: 'Sample product reviews with star ratings and free-text comments for sentiment and complaint analysis.',
    suggestedPrompt:
      'Run sentiment analysis on customer feedback, measure positive vs negative share, and list common complaints.',
    csvContent: `feedback_id,date,rating,feedback
FB-01,2026-10-01,5,Amazing analytics dashboard and very fast CSV uploads. Love the experience.
FB-02,2026-10-03,2,Delivery was delayed and support wait time was poor.
FB-03,2026-10-05,4,Good product quality and smooth setup process overall.
FB-04,2026-10-08,1,Broken connector and refund issue took way too long to resolve.
FB-05,2026-10-11,5,Excellent reliability and helpful onboarding team.
FB-06,2026-10-15,3,Value is decent though documentation is missing a few examples.
FB-07,2026-10-18,2,Slow response when opening large exports and minor error bug.
FB-08,2026-10-21,5,Best tool we tested this year and super easy for analysts.
FB-09,2026-10-25,4,Reliable reporting and clean visual summaries.
FB-10,2026-10-29,2,Support delay frustrated our team during a critical deadline.`,
  },
];
