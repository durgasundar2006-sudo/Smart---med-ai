SmartMed AI – Intelligent Hospital Medicine Inventory Management System

Project Overview

SmartMed AI is an intelligent hospital medicine inventory and supply management system designed to improve medicine stock monitoring and distribution across multiple hospitals.

The system helps monitor medicine availability, identify potential stock shortages, detect expiry risks, identify excess stock, and support medicine redistribution and procurement planning.

It also provides AI-powered insights to help users understand inventory conditions and make better supply management decisions.

The project uses simulated inventory data from five fictional hospitals for demonstration purposes.

Objectives

- Monitor medicine inventory across multiple hospitals.
- Identify medicines with low stock levels.
- Predict potential stockout situations.
- Detect medicines approaching their expiry dates.
- Identify excess inventory.
- Support medicine redistribution between hospitals.
- Assist with procurement planning.
- Provide understandable AI-generated inventory insights.

Key Features

1. Dashboard

Provides an overview of hospital medicine inventory, stock status, and important inventory indicators.

2. Multi-Hospital Inventory Monitoring

Displays medicine inventory information across five fictional hospitals.

3. Stockout Prediction

Helps identify medicines that may run out based on available inventory and consumption information.

4. Expiry Intelligence

Identifies medicines approaching their expiry dates and highlights potential expiry risks.

5. Excess Stock Identification

Helps identify medicines with excess inventory.

6. Medicine Redistribution

Supports identifying opportunities to transfer available excess medicine stock between hospitals.

7. Procurement Planning

Helps identify procurement requirements based on medicine availability and inventory needs.

8. Gemini AI Insights

Provides AI-generated explanations and insights based on inventory information.

Technologies Used

Technology| Purpose
React| Frontend development
Tailwind CSS| User interface styling
Node.js| Backend runtime
Express.js| Backend API
JavaScript| Application development
Gemini API| AI-powered insights
Git| Version control
GitHub| Source code hosting

System Architecture

The application follows a frontend and backend architecture.

The React frontend communicates with the Node.js and Express backend through API requests. The backend processes inventory-related information and provides data to the frontend.

## System Architecture

![System Architecture](./system%20architecture.jpg)

System Flowchart

The flowchart explains the overall application workflow, from accessing the dashboard to monitoring inventory and generating inventory insights.

## System Flowchart

![System Flowchart](./system%20flowchart.jpg)

Data Flow Diagram

The Data Flow Diagram illustrates how inventory information moves between the user interface, backend services, inventory processing, and AI insight generation.

### Data Flow Diagram

![Data Flow Diagram](./data%20flow%20diagram.jpg)

System Components

The application consists of dashboard, inventory monitoring, stock analysis, expiry intelligence, redistribution, procurement planning, and AI insight components.

### System Component Diagram

![System Component Diagram](./system%20component%20diagram.jpg)

Project Screenshots


## Application Screenshots

### 1. Dashboard

![Dashboard](./dashboard.png)

![Dashboard Overview](./dashboard%201.png)

### 2. Hospital Inventory

![Hospital Inventory](./hospital%20inventory.png)

![Hospital Inventory Details](./hospital%20inventory%201.png)

### 3. Stock Prediction

![Stock Prediction](./stock%20prediction.png)

![Stock Prediction Details](./stock%20prediction%201.png)

![Stock Prediction Analysis](./stock%20prediction%202.png)

### 4. Expiry Monitoring

![Expiry Monitoring](./expiry%20moniter.png)

![Expiry Monitoring Details](./expiry%20moniter%201.png)

![Expiry Monitoring Alerts](./expiry%20moniter%202.png)

### 5. Medicine Redistribution

![Medicine Redistribution](./redistribution.png)

### 6. Emergency Medicine Discovery

![Emergency Medicine Discovery](./discovery%20emergency.png)

### 7. Procurement Planning

![Procurement Planning](./procurement%20planning%201.png)


Project Structure

The project separates frontend and backend components for better organization and maintainability.

- "src/" – Frontend source code.
- "server/" – Backend source code.
- "public/" – Public application assets.
- "images/" – Project screenshots and diagrams.
- "package.json" – Project dependencies and scripts.
- ".gitignore" – Files excluded from version control.

Installation and Execution

Prerequisites

- Node.js
- npm
- Git

Step 1: Clone the Repository

git clone https://github.com/durgasundar2006-sudo/Smart---med-ai/blob/main/README.md?plain=1

Step 2: Open the Project

cd SmartMed-AI

Step 3: Install Dependencies

npm install

Step 4: Configure Environment Variables

Configure the required environment variables according to the project setup. Keep API keys and other secrets private.

Step 5: Run the Application

Use the development scripts configured in the project's package.json and backend configuration.

Data and Demonstration

This project uses simulated data representing five fictional hospitals. It is developed for educational and demonstration purposes and does not represent real hospital inventory records.

Scope and Limitations

- The application focuses on medicine inventory and supply management.
- Inventory analysis depends on the available input data.
- AI-generated insights are intended to support inventory understanding.
- The system does not provide medical diagnosis or treatment recommendations.
- Simulated data is used instead of real hospital records.

Author

Yadhushri B.S.

B.Tech – Computer Science and Engineering

Acknowledgement

This project was developed as an independent learning and software development project with the assistance of Google AI Studio.

Conclusion

SmartMed AI demonstrates how modern web technologies and AI-powered insights can support hospital medicine inventory monitoring and supply management.

The project aims to improve inventory visibility, identify potential shortages and expiry risks, and support more organized medicine distribution and procurement planning.
