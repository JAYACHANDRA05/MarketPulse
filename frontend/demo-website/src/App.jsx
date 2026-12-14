import { useEffect, useState } from 'react'
import { recordActivity, trackPageVisit } from './utils/activityTracking.js'
import './App.css'

const offerings = [
  {
    number: '01',
    title: 'Operations advisory',
    description: 'Clarify priorities, improve handoffs, and build practical plans your team can put to work.',
  },
  {
    number: '02',
    title: 'Supply planning',
    description: 'Bring purchasing, inventory, and supplier decisions into a more connected process.',
  },
  {
    number: '03',
    title: 'Systems integration',
    description: 'Make the tools you already use work together around your business processes.',
  },
]

const engagements = [
  { name: 'Focused project', detail: 'A defined scope, clear milestones, and a practical handover.' },
  { name: 'Ongoing support', detail: 'A steady advisory partnership shaped around your operating needs.' },
  { name: 'Custom engagement', detail: 'A tailored plan for multi-team or organization-wide work.' },
]

function App() {
  const [formMessage, setFormMessage] = useState('')

  useEffect(() => {
    trackPageVisit('HOMEPAGE_VISIT', window.location.pathname)
  }, [])

  function trackSection(eventType, section) {
    trackPageVisit(eventType, `${window.location.pathname}#${section}`)
  }

  function handleContactSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.reportValidity()) return
    const formData = new FormData(form)
    const firstName = String(formData.get('name') || '').trim().split(/\s+/)[0]
    setFormMessage(`Thanks${firstName ? `, ${firstName}` : ''}. Your request was recorded for this demo; no message was sent to a sales inbox.`)
    form.reset()
    void recordActivity('CONTACT_FORM_SUBMISSION', `${window.location.pathname}#contact`, { source: 'demo-website' })
  }

  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#home" aria-label="Northstar home">
          <span className="brand-symbol" aria-hidden="true">N</span>
          <span>Northstar<span className="brand-light"> Business Systems</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#about">About</a>
          <a href="#products" onClick={() => trackSection('PRODUCT_PAGE_VISIT', 'products')}>Services</a>
          <a href="#pricing" onClick={() => trackSection('PRICING_PAGE_VISIT', 'pricing')}>Engagements</a>
          <a href="#contact" className="nav-contact">Contact us</a>
        </nav>
      </header>

      <main>
        <section className="hero-section" id="home">
          <div className="hero-copy">
            <p className="eyebrow"><span /> Practical support for growing businesses</p>
            <h1>Make complex work feel <em>clear.</em></h1>
            <p className="hero-description">We help B2B teams improve the systems and everyday processes behind their most important work.</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#contact">Talk with our team</a>
              <a className="button button-secondary" href="#products" onClick={() => trackSection('PRODUCT_PAGE_VISIT', 'products')}>Explore our services <span aria-hidden="true">→</span></a>
            </div>
            <p className="hero-note">Thoughtful advice. Useful systems. Work that lasts.</p>
          </div>
          <aside className="hero-aside" aria-label="Our approach">
            <div className="aside-heading"><span className="aside-mark" aria-hidden="true">N</span><span>How we help</span></div>
            <h2>Better operations start with the right questions.</h2>
            <ul>
              <li><span>01</span> Understand how work moves today</li>
              <li><span>02</span> Find the changes with lasting value</li>
              <li><span>03</span> Put a clear plan into practice</li>
            </ul>
            <a href="#about">Get to know Northstar <span aria-hidden="true">↗</span></a>
          </aside>
        </section>

        <section className="intro-section section-wrap" id="about">
          <div className="section-kicker">A more considered way forward</div>
          <div className="intro-grid">
            <h2>Good systems make room for good work.</h2>
            <div className="intro-copy">
              <p>Northstar works alongside business leaders to make operations easier to understand and simpler to improve. We combine clear advice with hands-on support, so progress fits the way your people actually work.</p>
              <a className="text-link" href="#products" onClick={() => trackSection('PRODUCT_PAGE_VISIT', 'products')}>See how we can help <span aria-hidden="true">→</span></a>
            </div>
          </div>
        </section>

        <section className="services-section" id="products">
          <div className="section-wrap">
            <div className="section-heading">
              <div><div className="section-kicker">What we do</div><h2>Support for the work behind your business.</h2></div>
              <p>Start with a specific challenge or work with us to shape a broader plan.</p>
            </div>
            <div className="service-grid">
              {offerings.map((offering) => (
                <article className="service-card" key={offering.number}>
                  <span className="service-number">{offering.number}</span>
                  <h3>{offering.title}</h3>
                  <p>{offering.description}</p>
                  <a href="#contact">Discuss this service <span aria-hidden="true">→</span></a>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="pricing-section section-wrap" id="pricing">
          <div className="section-heading pricing-heading">
            <div><div className="section-kicker">Ways to work together</div><h2>A clear scope comes first.</h2></div>
            <p>We shape each engagement around your goals, team, and timeline. Get in touch for a conversation about scope and pricing.</p>
          </div>
          <div className="engagement-grid">
            {engagements.map((engagement, index) => (
              <article className={`engagement-card${index === 1 ? ' engagement-featured' : ''}`} key={engagement.name}>
                <span>{index === 1 ? 'CONTINUOUS PARTNERSHIP' : 'DEFINED SCOPE'}</span>
                <h3>{engagement.name}</h3>
                <p>{engagement.detail}</p>
                <a href="#contact" onClick={() => trackSection('PRICING_PAGE_VISIT', 'pricing')}>Request a proposal <span aria-hidden="true">→</span></a>
              </article>
            ))}
          </div>
        </section>

        <section className="contact-section" id="contact">
          <div className="section-wrap contact-grid">
            <div className="contact-copy">
              <div className="section-kicker">Start a conversation</div>
              <h2>Tell us what you’re working through.</h2>
              <p>Share a little about your organization and the challenge in front of you. We’ll help you think through a useful next step.</p>
              <div className="contact-detail"><span className="contact-detail-mark" aria-hidden="true">N</span><span>Northstar Business Systems<small>Practical support for B2B teams</small></span></div>
            </div>
            <form className="contact-form" onSubmit={handleContactSubmit}>
              <label htmlFor="contact-name">Your name</label>
              <input id="contact-name" name="name" type="text" autoComplete="name" required />
              <label htmlFor="contact-company">Company</label>
              <input id="contact-company" name="company" type="text" autoComplete="organization" required />
              <label htmlFor="contact-email">Work email</label>
              <input id="contact-email" name="email" type="email" autoComplete="email" required />
              <label htmlFor="contact-message">How can we help?</label>
              <textarea id="contact-message" name="message" rows="4" required />
              <button className="button button-primary" type="submit">Send enquiry <span aria-hidden="true">→</span></button>
              {formMessage && <p className="form-success" role="status">{formMessage}</p>}
            </form>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#home"><span className="brand-symbol" aria-hidden="true">N</span><span>Northstar<span className="brand-light"> Business Systems</span></span></a>
        <span>Clear thinking for better business operations.</span>
        <a href="#home">Back to top ↑</a>
        <small>© {new Date().getFullYear()} Northstar Business Systems</small>
      </footer>
    </div>
  )
}

export default App
