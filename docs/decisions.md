# Architecture decisions

## Initial technology choices

- Use JavaScript with React and Vite for both frontend applications.
- Keep the CRM frontend and demo website as separate Vite projects.
- Use Node.js and Express for the API.
- Prepare MongoDB access with Mongoose, while keeping the initial health check independent of MongoDB availability.
- Keep the first implementation small and beginner-friendly.
