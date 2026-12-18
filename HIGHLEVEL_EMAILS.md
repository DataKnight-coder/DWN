# HighLevel email set (ready to paste)

Rules used in every email: email contact only (hello@drhauwaphd.ca), no price (say "see the price at checkout"), no income promises, no phone or WhatsApp.
In HighLevel: sender name `Dr. Hauwa | Diaspora Wealth Network`, reply-to `hello@drhauwaphd.ca`. Keep HighLevel's automatic footer (unsubscribe link and your business mailing address). Do not remove it.
Merge field for the first name: `{{contact.first_name}}`. If it is empty, HighLevel shows the fallback "there" (set the fallback in the editor).

Webinar details (from the site config): 26 December 2026. 1 p.m. Edmonton, 3 p.m. Toronto, 8 p.m. UK, 9 p.m. Nigeria.
Registration and join link: https://selfany.com/w/DrHauwaPhD1

IMPORTANT before turning on emails A to F: check if Selfany already sends its own reminders. If it does, send only C and D from here, or none, so people do not get doubles.

---

## Part 1. Webinar emails (trigger: tag `webinar-26-dec-registered`)

### A. Confirmation (send when the tag is added)
Subject: You are in: the free Own Your Future webinar
Preview: 26 December, with Dr. Hauwa

Hi {{contact.first_name}},

You are registered for the free Own Your Future webinar on 26 December 2026.

When: 1 p.m. Edmonton, 3 p.m. Toronto, 8 p.m. UK, 9 p.m. Nigeria.

We will look at skills, career opportunities, income ideas and financial stability planning, and why you do not have to figure it all out alone.

Your link to join: https://selfany.com/w/DrHauwaPhD1

Add it to your calendar so you do not miss it. Questions? Reply to this email.

Dr. Hauwa
Diaspora Wealth Network

### B. One week before (send 19 December 2026)
Subject: One week to the free webinar
Preview: Here is how to get the most from it

Hi {{contact.first_name}},

The free Own Your Future webinar is one week away, on 26 December: 1 p.m. Edmonton, 3 p.m. Toronto, 8 p.m. UK, 9 p.m. Nigeria.

To get the most from it, write down one thing you want help with: a career step, an income idea, or a money question. We will cover these areas, and you can bring your question.

Join link: https://selfany.com/w/DrHauwaPhD1

See you there,
Dr. Hauwa

### C. One day before (send 25 December 2026, 12:00 Edmonton time)
Subject: Tomorrow: your free webinar
Preview: Time zones and your link

Hi {{contact.first_name}},

Tomorrow is the free Own Your Future webinar.

1 p.m. Edmonton, 3 p.m. Toronto, 8 p.m. UK, 9 p.m. Nigeria.

Join here: https://selfany.com/w/DrHauwaPhD1

Tip: open the link a few minutes early so you are in before we start.

Dr. Hauwa

### D. One hour before (send 26 December 2026, 12:00 Edmonton time)
Subject: Starting in 1 hour
Preview: Your join link

Hi {{contact.first_name}},

The free webinar starts in one hour. Here is your link:
https://selfany.com/w/DrHauwaPhD1

See you inside,
Dr. Hauwa

### E. After the webinar, for people who attended (trigger: tag `webinar-26-dec-attended`, send the next day)
Subject: Thank you for joining. Your next step
Preview: Where to go from here

Hi {{contact.first_name}},

Thank you for joining the free webinar. I enjoyed sharing it with you.

If you want to go further, here are two next steps:
- **Talk it through with me.** Book a one-to-one strategy session: https://selfany.com/oneononewithdrhauwa
- **Build with others.** The Diaspora Wealth Network is a private, paid community with live training and mentorship. See the price at checkout: https://selfany.com/thedwn

No pressure. Results vary by person and nothing is guaranteed. If you have a question, reply to this email.

Dr. Hauwa
Diaspora Wealth Network

### F. After the webinar, for people who registered but did not attend (send the next day to the tag `webinar-26-dec-registered` without `webinar-26-dec-attended`)
Subject: We missed you at the webinar
Preview: Free guides while you wait

Hi {{contact.first_name}},

We missed you at the free webinar. Life gets busy, and that is fine.

While you wait for the next free training, these guides are free and practical:
- How to build credit in Canada: https://drhauwaphd.ca/blog/build-credit-canada-newcomers/
- Turn your skills into online income: https://drhauwaphd.ca/blog/monetize-your-skills-online/

I will share the date of the next training when it is set. Reply if you have a question.

Dr. Hauwa

---

## Part 2. Interest follow-up (for people from the website popup or forms)

Start these on day 6 after sign-up, because the website already sends two emails in the first 5 days. In HighLevel: trigger on the interest tag, wait 6 days, send once. One email per interest. Stop if the contact joins `dwn-member`.

### G1. interest-credit
Subject: A quick note about credit in Canada
Hi {{contact.first_name}}, many newcomers find that credit is the first thing to build and the thing nobody explains. My free guide walks through it with links to official sources: https://drhauwaphd.ca/blog/build-credit-canada-newcomers/ If you have a question, reply to this email. Dr. Hauwa

### G2. interest-careers
Subject: Your next career step in Canada
Hi {{contact.first_name}}, if you are working on your career in Canada, start with a resume that fits the Canadian format: https://drhauwaphd.ca/blog/canadian-resume-format-newcomers/ Then read how to change careers: https://drhauwaphd.ca/blog/career-change-canada-newcomers/ Reply and tell me what you are aiming for. Dr. Hauwa

### G3. interest-real-estate
Subject: Lower your housing costs, step by step
Hi {{contact.first_name}}, housing is the biggest cost for most families. I teach a self-paced course on strategically reducing it. It is educational only, rules differ by country, and results vary: https://selfany.com/rentfree For a free start, read: https://drhauwaphd.ca/blog/start-real-estate-investing-canada/ Dr. Hauwa

### G4. interest-online-income
Subject: Online income, the realistic way
Hi {{contact.first_name}}, there is a lot of noise about earning online. Start with the skill you already have. My free guide shows how: https://drhauwaphd.ca/blog/monetize-your-skills-online/ Nothing is guaranteed and results vary. Dr. Hauwa

### G5. interest-ai-skills
Subject: AI skills, and how to avoid the scams
Hi {{contact.first_name}}, interest in AI work is high and so are the scams. Read this first: https://drhauwaphd.ca/blog/ai-training-job-scams/ Then see the free guide: https://drhauwaphd.ca/blog/ai-training-jobs-guide/ Dr. Hauwa

---

## Part 3. HighLevel setup checklist (about 30 minutes, you do this inside HighLevel)

1. Settings, then Email Services: add a sending domain (for example `send.drhauwaphd.ca`) and add the records HighLevel shows to your DNS. This keeps emails out of spam.
2. Settings, then Business Profile: enter your business mailing address for the email footer.
3. Settings, then My Staff: add Dr. Hauwa, then open the calendar "Strategy Session with Dr. Hauwa" and assign her as team member.
4. Automation, then Workflows, then Create: one workflow per email above. Trigger "Contact Tag Added" (or tag plus a wait step), action "Send Email". Add the condition "do not send if tag `unsubscribed` is present".
5. Send a test of each email to your own address before turning anything on.
