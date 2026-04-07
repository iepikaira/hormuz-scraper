// scraper.js - Railway/Puppeteer scraper for hormuztracker.org
const puppeteer = require('puppeteer');
const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Constants for maintainability
const TARGET_URL = 'https://hormuztracker.org/';
const SELECTORS = {
  energyPrices: '.energy-prices-section',
  carrierStatus: '.carrier-status-list',
  shipCount: '.vessels-detected',
  disruptionDays: '.disruption-days',
  countryMarkers: '.country-marker',
  lastUpdated: '.last-updated'
};

// Helper: Extract structured data from rendered DOM
function extractHormuzData(page) {
  return page.evaluate((selectors) => {
    const getText = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.textContent.trim() : null;
    };
    
    const getAll = (sel) => 
      Array.from(document.querySelectorAll(sel)).map(el => el.textContent.trim());

    // Energy prices
    const energyPrices = [];
    document.querySelectorAll('.energy-price-card').forEach(card => {
      energyPrices.push({
        name: card.querySelector('.price-name')?.textContent.trim(),
        current: card.querySelector('.price-current')?.textContent.trim(),
        change: card.querySelector('.price-change')?.textContent.trim()
      });
    });

    // Carrier status
    const carriers = [];
    document.querySelectorAll('.carrier-item').forEach(item => {
      carriers.push({
        name: item.querySelector('.carrier-name')?.textContent.trim(),
        status: item.querySelector('.carrier-status')?.textContent.trim(),
        vessels: item.querySelector('.carrier-vessels')?.textContent.trim(),
        updated: item.querySelector('.carrier-updated')?.textContent.trim()
      });
    });

    // Countries with emergencies
    const countries = [];
    document.querySelectorAll('.country-card').forEach(card => {
      countries.push({
        code: card.dataset.countryCode,
        name: card.querySelector('.country-name')?.textContent.trim(),
        severity: card.dataset.severity,
        measures: getAll('.country-measure', card)
      });
    });

    return {
      meta: {
        scrapedAt: new Date().toISOString(),
        sourceUrl: TARGET_URL,
        lastUpdated: getText(selectors.lastUpdated)
      },
      summary: {
        disruptionDays: parseInt(getText(selectors.disruptionDays)) || 0,
        vesselsDetected: getText(selectors.shipCount),
        carriersSuspended: getAll('.carrier-suspended').length
      },
      energyPrices,
      carriers,
      countries
    };
  }, SELECTORS);
}

// Main scrape endpoint
app.get('/api/hormuz', async (req, res) => {
  let browser;
  try {
    console.log(`🚀 Launching Puppeteer for ${TARGET_URL}`);
    
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu'
      ]
    });

    const page = await browser.newPage();
    
    // Set realistic headers to reduce bot detection
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    });
    
    // Navigate and wait for dynamic content
    await page.goto(TARGET_URL, { 
      waitUntil: 'networkidle2',
      timeout: 60000 
    });
    
    // Wait for key dynamic elements to render
    await page.waitForSelector('.energy-price-card', { timeout: 30000 });
    
    // Optional: scroll to trigger lazy-loaded content
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise(r => setTimeout(r, 2000));
    
    // Extract and return data
    const data = await extractHormuzData(page);
    res.json({ success: true, data });
    
  } catch (error) {
    console.error('❌ Scraping error:', error.message);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      fallback: process.env.NODE_ENV === 'production' ? null : { demo: true }
    });
  } finally {
    if (browser) await browser.close();
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`✅ Scraper running on port ${PORT}`);
});