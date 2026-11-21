const { createApp } = require('./src/app');
const { PORT } = require('./src/config');

const app = createApp();

app.listen(PORT, (error) => {
  if (error) {
    console.error('Error starting the server:', error);
  } else {
    console.log(`Server is running on http://localhost:${PORT}`);
  }
});
