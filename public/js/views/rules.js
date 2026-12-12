// Content rules for characters shared on Explore. Linked from the publish
// and report dialogs and the footer.

export async function render(main) {
  document.title = "Content rules · MoonPaper";
  main.innerHTML = `
    <div class="wrap page page-narrow">
      <div class="page-head">
        <div>
          <h1>Content rules</h1>
          <p class="lead">For characters shared on Explore. What you keep private in your own browser is up to you.</p>
        </div>
      </div>
      <div class="card prose">
        <h2 class="card-title">Rate it honestly</h2>
        <p>Characters of every rating are welcome, as long as the rating fits:</p>
        <ul>
          <li><strong>Safe for work:</strong> fine for anyone.</li>
          <li><strong>Mature:</strong> 18+ dark themes, violence or romance.</li>
          <li><strong>Explicit:</strong> 18+ sexual content.</li>
        </ul>
        <p>Mature and Explicit characters are for adults only. A character rated lower than its content may be re-rated or removed.</p>
      </div>
      <div class="card prose">
        <h2 class="card-title">Never allowed</h2>
        <ul>
          <li><strong>Minors in sexual content.</strong> No characters who are under 18, or who look, act or are described like children, in any sexual or sexualised content. Saying they are "really 500 years old" does not change this. These are removed at once and the account is closed.</li>
          <li><strong>Real people in sexual content,</strong> or characters made to harass, threaten or expose a real person.</li>
          <li><strong>Hate:</strong> content that attacks people for who they are.</li>
          <li><strong>Other people's work</strong> uploaded without their permission.</li>
          <li><strong>Spam, ads, scams</strong> or harmful links.</li>
          <li>Anything else that is illegal.</li>
        </ul>
      </div>
      <div class="card prose">
        <h2 class="card-title">If you see something</h2>
        <p>Open the character and use the flag button to report it. Reports are private and reviewed by the developer. Characters that break these rules are removed, and serious or repeated cases lose their account.</p>
      </div>
    </div>`;
}
