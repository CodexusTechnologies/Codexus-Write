/* Built in templates. Each returns { title, html, layout? } */
(function () {
  const today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

  const T = [
    {
      id: 'blank', name: 'Blank document', desc: 'A clean page to start fresh',
      build: () => ({ title: 'Untitled document', html: '<p><br></p>' })
    },
    {
      id: 'welcome', name: 'Welcome tour', desc: 'See what Codexus Write can do',
      build: () => ({
        title: 'Welcome to Codexus Write',
        html: `
<p class="title">Welcome to Codexus Write</p>
<p class="subtitle">Your words, beautifully arranged. On every device you own.</p>
<p>Codexus Write is a complete writing studio. Draft reports, letters, essays, resumes and books with a familiar ribbon, real pages, professional styles and export to the formats the world already uses.</p>
<h2>Write with style</h2>
<p>Use the <strong>Styles gallery</strong> on the Home tab to turn any paragraph into a <em>Title</em>, a heading or a quote. Mix <strong>bold</strong>, <em>italic</em>, <u>underline</u>, <span style="color: rgb(47, 85, 212);">colour</span> and <span style="background-color: rgb(255, 245, 157);">highlights</span> freely.</p>
<blockquote>Good writing is clear thinking made visible. Codexus Write keeps the tools out of your way so the thinking can come through.</blockquote>
<h2>Plan your work</h2>
<ul class="checklist"><li class="done">Open Codexus Write</li><li class="done">Pick a template from File, New</li><li>Write something wonderful</li><li>Export to Word, PDF, HTML or Markdown</li></ul>
<h2>Organise information</h2>
<table class="striped"><thead><tr><th>Feature</th><th>Where to find it</th><th>Shortcut</th></tr></thead><tbody><tr><td>Insert a table</td><td>Insert, Table</td><td>Grid picker</td></tr><tr><td>Find and replace</td><td>Home, Find</td><td>Ctrl + H</td></tr><tr><td>Command search</td><td>Title bar</td><td>Ctrl + K</td></tr><tr><td>Focus mode</td><td>View, Focus</td><td>F11</td></tr></tbody></table>
<div class="callout"><p><strong>Tip:</strong> Your work is saved automatically to your private library on this device. Nothing leaves your device unless you export or share it.</p></div>
<h3>Next steps</h3>
<ol><li>Open the <strong>File</strong> tab and browse the templates.</li><li>Try <strong>View, Dark mode</strong> for late night writing.</li><li>Press <strong>Ctrl + K</strong> and type any command you need.</li></ol>
<p>Happy writing.</p>`
      })
    },
    {
      id: 'report', name: 'Business report', desc: 'Structured report with summary and data',
      build: () => ({
        title: 'Quarterly Business Report',
        html: `
<p class="title">Quarterly Business Report</p>
<p class="subtitle">Prepared by the Strategy Office &middot; ${today()}</p>
<div class="toc" contenteditable="false"><div class="toc-title">Contents</div><a href="#" class="t1">Executive summary<span>1</span></a><a href="#" class="t1">Performance overview<span>1</span></a><a href="#" class="t2">Revenue by region<span>1</span></a><a href="#" class="t1">Recommendations<span>2</span></a></div>
<h1>Executive summary</h1>
<p>This quarter the business delivered strong growth across every region, supported by a successful product launch and improved customer retention. Operating costs remained within budget while investment in research continued as planned.</p>
<div class="callout"><p><strong>Highlight:</strong> Revenue grew 18 percent year over year, the strongest quarter on record.</p></div>
<h1>Performance overview</h1>
<p>The table below summarises results for the quarter compared with the same period last year.</p>
<h2>Revenue by region</h2>
<table class="striped"><thead><tr><th>Region</th><th>This quarter</th><th>Last year</th><th>Change</th></tr></thead><tbody><tr><td>Asia Pacific</td><td>$4.2M</td><td>$3.4M</td><td>+23%</td></tr><tr><td>Europe</td><td>$3.1M</td><td>$2.7M</td><td>+15%</td></tr><tr><td>Americas</td><td>$5.6M</td><td>$4.9M</td><td>+14%</td></tr><tr><td><strong>Total</strong></td><td><strong>$12.9M</strong></td><td><strong>$11.0M</strong></td><td><strong>+18%</strong></td></tr></tbody></table>
<h1>Recommendations</h1>
<ol><li>Expand the sales team in Asia Pacific to capture rising demand.</li><li>Accelerate the partner programme in Europe.</li><li>Continue investment in customer success to protect retention.</li></ol>`
      })
    },
    {
      id: 'resume', name: 'Resume', desc: 'Modern one page resume',
      build: () => ({
        title: 'Resume',
        html: `
<p class="title">Alex Morgan</p>
<p class="subtitle">Product Designer &middot; alex.morgan@example.com &middot; +1 555 0100 &middot; Portfolio: alexmorgan.design</p>
<h2>Profile</h2>
<p>Product designer with eight years of experience shaping digital products used by millions. Passionate about clear interfaces, accessible design and teams that ship.</p>
<h2>Experience</h2>
<h3>Lead Product Designer, Northwind Labs</h3>
<p><em>2021 to present</em></p>
<ul><li>Led the redesign of the flagship mobile app, increasing daily active users by 32 percent.</li><li>Built and maintained a design system used by six product teams.</li><li>Mentored a team of five designers.</li></ul>
<h3>Product Designer, Blue Harbor</h3>
<p><em>2017 to 2021</em></p>
<ul><li>Designed onboarding flows that improved activation by 21 percent.</li><li>Ran weekly research sessions with customers.</li></ul>
<h2>Education</h2>
<p><strong>BA Interaction Design</strong>, City University, 2017</p>
<h2>Skills</h2>
<p>Interface design &middot; Prototyping &middot; User research &middot; Design systems &middot; Accessibility</p>`
      })
    },
    {
      id: 'letter', name: 'Cover letter', desc: 'Professional letter layout',
      build: () => ({
        title: 'Cover Letter',
        html: `
<p><strong>Alex Morgan</strong><br>12 Garden Street<br>Springfield<br>alex.morgan@example.com</p>
<p>${today()}</p>
<p>Hiring Manager<br>Northwind Labs<br>200 Market Avenue</p>
<p>Dear Hiring Manager,</p>
<p>I am excited to apply for the Senior Product Designer role at Northwind Labs. Your focus on thoughtful, accessible products matches the work I care about most.</p>
<p>In my current role I led a full redesign of our mobile experience, working closely with engineering and research to ship improvements that lifted engagement by a third. I would love to bring the same energy to your team.</p>
<p>Thank you for your time and consideration. I look forward to speaking with you.</p>
<p>Sincerely,</p>
<p class="signature">Alex Morgan</p>`
      })
    },
    {
      id: 'meeting', name: 'Meeting notes', desc: 'Agenda, notes and action items',
      build: () => ({
        title: 'Meeting Notes',
        html: `
<p class="title">Team Meeting</p>
<p class="subtitle">${today()} &middot; Conference Room B</p>
<h2>Attendees</h2>
<p>Priya, Daniel, Mei, Jordan</p>
<h2>Agenda</h2>
<ol><li>Project status update</li><li>Launch timeline</li><li>Open questions</li></ol>
<h2>Notes</h2>
<p>The design review was completed on time. Engineering expects the beta build next Thursday.</p>
<h2>Action items</h2>
<ul class="checklist"><li>Daniel to share the beta build with testers</li><li>Mei to finalise launch copy</li><li class="done">Priya to book the launch venue</li></ul>`
      })
    },
    {
      id: 'proposal', name: 'Project proposal', desc: 'Pitch an idea with goals and budget',
      build: () => ({
        title: 'Project Proposal',
        html: `
<p class="title">Project Proposal</p>
<p class="subtitle">Customer Portal Modernisation</p>
<h1>Overview</h1>
<p>We propose rebuilding the customer portal to give clients a faster, simpler way to manage their accounts on any device.</p>
<h1>Goals</h1>
<ul><li>Reduce support requests by 30 percent</li><li>Deliver a fully responsive experience</li><li>Launch within two quarters</li></ul>
<h1>Timeline</h1>
<table><thead><tr><th>Phase</th><th>Duration</th><th>Outcome</th></tr></thead><tbody><tr><td>Discovery</td><td>4 weeks</td><td>Research report</td></tr><tr><td>Design</td><td>6 weeks</td><td>Approved prototype</td></tr><tr><td>Build</td><td>10 weeks</td><td>Production release</td></tr></tbody></table>
<h1>Budget</h1>
<p>The total estimated budget is <strong>$240,000</strong>, including design, engineering and testing.</p>`
      })
    },
    {
      id: 'essay', name: 'Academic essay', desc: 'Title page, sections and references',
      build: () => ({
        title: 'Essay',
        html: `
<p class="title" style="text-align: center;">The Future of Renewable Energy</p>
<p class="subtitle" style="text-align: center;">Student Name &middot; Course Name &middot; ${today()}</p>
<h1>Introduction</h1>
<p style="text-align: justify;">Renewable energy has moved from the margins of policy debate to the centre of economic planning. This essay examines the forces driving that change and the challenges that remain.</p>
<h1>Discussion</h1>
<p style="text-align: justify;">Falling costs for solar and wind generation have changed the economics of electricity. Storage technology is now the key to reliable supply.</p>
<h1>Conclusion</h1>
<p style="text-align: justify;">With continued investment, renewable sources can provide the majority of global electricity within a generation.</p>
<h2>References</h2>
<p>International Energy Agency. <em>World Energy Outlook</em>. Paris.</p>`
      })
    },
    {
      id: 'newsletter', name: 'Newsletter', desc: 'Two column news layout',
      build: () => ({
        title: 'Newsletter',
        layout: { columns: 2 },
        html: `
<p class="title">The Monthly Bulletin</p>
<p class="subtitle">News and stories from our community</p>
<h2>A record month</h2>
<p>Our volunteers planted more than two thousand trees across the city this month, beating last year's total in just four weeks.</p>
<h2>Upcoming events</h2>
<ul><li>Community fair, first Saturday</li><li>Library book swap, every Sunday</li><li>Charity run, end of the month</li></ul>
<h2>Member spotlight</h2>
<p>This month we celebrate Maria, who has organised the weekend market for ten years. Thank you, Maria!</p>
<blockquote>Small acts, multiplied by many people, can transform the world.</blockquote>
<h2>Get involved</h2>
<p>We are always looking for new volunteers. Reply to this newsletter to join a team.</p>`
      })
    }
  ];

  window.CW = window.CW || {};
  CW.Templates = T;
})();
