# Privacy

TravelReplay holds your trip in the current tab's memory. Refreshing resets the editor. The app does not store itineraries in cookies, local storage, a database or a cloud account. It has no advertising.

- City lookup, file parsing, path estimation and video export happen locally. Your routes and recordings are never sent to a routing service or video server.
- The browser requests static files for the site. World imagery and flag data are bundled so the app does not request individual map tiles or flags by destination. An additional geography file loads for estimates. The browser may cache the public files.
- The public site uses [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). GitHub logs visitor IP addresses for security. External links have their own privacy practices.
- Saved JSON can contain exact track coordinates. Downloads remain on your device until you remove them. Your own browser or device may sync them. Review a file before sharing.
- GitHub issues and pull requests are public. Use fictional routes when reporting a problem.

## Optional Google Analytics

Only the official [public editor](https://waariss.github.io/TravelReplay/) offers Google Analytics 4 when a public measurement ID is configured. Local copies, forks, development builds and this site's credits page do not run it. Browsers signaling Global Privacy Control or Do Not Track skip the integration.

Choosing **Allow** loads the Google tag. Before you allow analytics, and if you decline, the app sends no analytics requests. All editing and export features work either way. Use **Analytics** below your route to change your choice. Declining stops future collection by the app and clears its analytics cookies. It does not erase data previously sent. The browser remembers the choice under `travelreplay.analytics.v1` in local storage when available. This preference contains no trip information.

We use these counts to understand how visitors use the editor.

| Event | When it is sent after consent |
| --- | --- |
| `page_view` | Once per editor page load |
| `trip_started` | First city added or first nonempty route imported per page load |
| `video_created` | Each successful video creation |
| `download_clicked` | Each video download button press. It cannot confirm the file was saved. |

The app sends a fixed page address and fixed event names. A tagged TikTok link sets the source to TikTok and medium to social. The app does not add route data, coordinates, searches, filenames, JSON, videos, full referring links or arbitrary URL parameters to analytics.

Google receives common connection information such as your IP address and browser headers. Analytics can measure sessions, engagement, device characteristics and approximate geographic region. TravelReplay requests first-party analytics cookies lasting up to 90 days from the latest activity. Advertising consent stays denied and Google signals and ad personalization are disabled in the tag. See [how Google uses information from partner sites](https://policies.google.com/technologies/partner-sites) and [GA4 cookies](https://support.google.com/analytics/answer/11397207). Counts are estimates because some visitors decline or block analytics.
