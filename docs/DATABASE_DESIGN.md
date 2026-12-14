# Database design

The backend connects to MongoDB through Mongoose using the `MONGO_URI` environment variable.

## User

`backend/src/models/User.js` defines the initial User document:

| Field | Type | Rules |
|---|---|---|
| `name` | String | Required; trims surrounding whitespace |
| `email` | String | Required; unique; lowercases and trims |
| `password` | String | Required; excluded from normal queries with `select: false` |
| `role` | String | Required; one of `Admin`, `Sales Manager`, `Sales Representative`, or `Marketing Manager`; defaults to `Sales Representative` |
| `isActive` | Boolean | Defaults to `true` |
| `createdAt` | Date | Added automatically by Mongoose timestamps |
| `updatedAt` | Date | Added and maintained automatically by Mongoose timestamps |

The schema declares a unique index on `email` and a regular index on `role`. Field options create these indexes directly; no duplicate schema-level indexes are declared.

The password is not hashed yet. Password hashing and authentication are outside this model task and must be implemented before storing real user credentials.

## Contact

`backend/src/models/Contact.js` stores people associated with a company.

| Field | Type | Rules |
|---|---|---|
| `firstName` | String | Required; trims surrounding whitespace |
| `lastName` | String | Required; trims surrounding whitespace |
| `email` | String | Optional; trims and lowercases; indexed but not unique |
| `phone` | String | Optional; trims surrounding whitespace |
| `designation` | String | Optional; trims surrounding whitespace |
| `companyId` | ObjectId | Required reference to `Company`; indexed |
| `createdAt` | Date | Added automatically by Mongoose timestamps |
| `updatedAt` | Date | Added and maintained automatically by Mongoose timestamps |

The schema also has a compound index on `firstName` and `lastName` to support name lookups. Contact API responses include the company reference ID without populating additional company fields. The create, list, detail, and update APIs use this reference ID to associate contacts with existing companies. The delete API removes only the selected Contact document; it does not delete the referenced Company.

## Lead

`backend/src/models/Lead.js` stores a sales lead and references its company, optional contact, assigned user, and optional future campaign.

| Field | Type | Rules |
|---|---|---|
| `title` | String | Required; trims surrounding whitespace |
| `companyId` | ObjectId | Required reference to `Company`; indexed |
| `contactId` | ObjectId | Optional reference to `Contact`; indexed |
| `assignedTo` | ObjectId | Required reference to `User`; indexed |
| `status` | String | Required; one of New, Contacted, Qualified, Proposal, Negotiation, Converted, or Lost; defaults to New; indexed |
| `estimatedValue` | Number | Optional; minimum 0 |
| `notes` | Subdocument array | Each note has required trimmed `text`, required `addedBy` User reference, and `createdAt` defaulting to the current date |
| `convertedAt` | Date | Optional; reserved for conversion workflow |
| `campaignId` | ObjectId | Optional reference to `Campaign` for attribution |
| `createdAt` | Date | Added automatically by Mongoose timestamps; indexed |
| `updatedAt` | Date | Added and maintained automatically by Mongoose timestamps |

Lead creation verifies company, contact/company association, and active user references. The current create API rejects client supplied `convertedAt` and `campaignId`; campaign attribution is not automatic. Lead listing uses a title regex search and optional status filter with the same MongoDB conditions for both result retrieval and count; supported sorts and `skip`/`limit` pagination are applied in MongoDB. Lead detail responses select only the approved lead fields. The update API allows changes to the title, company, contact, assignee, status, and estimated value while preserving notes and lifecycle fields; company and contact references are checked together so the contact remains associated with the selected company. Note APIs append embedded note subdocuments atomically, set the author from the authenticated user, and return only note text, author ID, and creation time. The conversion API sets status to `Converted` and generates `convertedAt` on the server, while the normal update API rejects direct conversion. Deleting a Lead removes its embedded notes with the Lead document, but leaves separately stored referenced Company, Contact, User, and Campaign documents unchanged.

## Activity

`backend/src/models/Activity.js` stores an event associated with an identified company, an anonymous visitor, or both. `POST /api/activities` accepts public event-ingestion requests and validates any company reference before saving.

| Field | Type | Rules |
|---|---|---|
| `companyId` | ObjectId | Optional reference to `Company` |
| `visitorId` | String | Optional; trims surrounding whitespace |
| `eventType` | String | Required; one of HOMEPAGE_VISIT, PRODUCT_PAGE_VISIT, PRICING_PAGE_VISIT, BROCHURE_DOWNLOAD, CONTACT_FORM_SUBMISSION, or REPEATED_VISIT |
| `page` | String | Required; trims surrounding whitespace |
| `timestamp` | Date | Required; defaults to the current server time and records the event time |
| `sessionId` | String | Required; trims surrounding whitespace |
| `metadata` | Mixed | Optional event-specific information |
| `campaignId` | ObjectId | Optional reference to `Campaign` for attribution |

At least one of `companyId` or `visitorId` must be present. The public API does not accept `timestamp`, `campaignId`, or `_id`; the event timestamp is generated by the model. It is the model's time field, so automatic `createdAt` and `updatedAt` timestamps are disabled to avoid redundant timestamps. Individual indexes support lookups by company, visitor, event type, timestamp, and session. Authenticated read APIs can filter by company, visitor, event type, session, and timestamp range, then sort newest first and paginate; the activity count uses the same filters as the records query.

The intent scoring service recalculates a Company's `intentScore` from its company-linked Activities using the configured event weights and caps the result at 100. Public Activity creation saves the event first, then runs this service for company-linked events; visitor-only events do not trigger scoring. The service returns a per-event count and point breakdown but does not store a separate score record. If recalculation fails, the saved Activity remains and the API reports the partial failure.

## Campaign

`backend/src/models/Campaign.js` stores marketing campaigns. It has a required trimmed `name`, optional `description`, optional `type` (`Email`, `Event`, `Advertisement`, `Social Media`, or `Other`), required `status` (`Draft`, `Active`, `Paused`, or `Completed`, default `Draft`), required `startDate` and `endDate`, and a required `createdBy` reference to User. Mongoose timestamps provide `createdAt` and `updatedAt`. A document validator rejects an end date earlier than the start date. Name, status, and date-range indexes support campaign lookups.

## CampaignAccount

`backend/src/models/CampaignAccount.js` is the join collection associating campaigns with companies. Each document has required `campaignId` and `companyId` ObjectId references and timestamps. A unique compound index on `{ campaignId, companyId }` prevents duplicate assignments; a company index supports reverse lookups. Deleting a Campaign explicitly removes its CampaignAccount rows but does not delete Company or User documents and does not alter Lead or Activity records that retain optional `campaignId` references.

## Notification

`backend/src/models/Notification.js` stores recipient-specific notifications. Each record has a required User `recipient`, required `type` (`LEAD_ASSIGNED` initially), required trimmed `title` and `message`, optional Lead `relatedLead`, and `isRead` defaulting to false. Mongoose timestamps record creation and updates. Recipient/date and recipient/read indexes support recent history and unread counts. Notification API queries and mutations include the authenticated recipient in their database filters.
