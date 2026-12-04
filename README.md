# Stedule

<img align="left" src="images/logoStedule01.2.png" alt="Stedule Logo" width="100">
  
A calendar application that saves its data in a local .ics file.

The goal of this application is to provide an alternative to Google Calendar that does not depend on storing your data on a proprietary cloud. Instead, you have full control over your data, and you choose if and how to sync it.

For example, you could use the OSS [Syncthing](https://syncthing.net/).

## Changelog

- 261204, **v0.8.7-alpha**: Improved draft experience; fixed minor UI bug
- 261129, **v0.8.6-alpha**: Introduced go-to-date functionality; introduced custom date and time selectors; Improved drag mode
- 261128, **v0.8.5-alpha**: Improved UI animations and layout majorly
- 261122, **v0.8.4-alpha**: Introduced toggling criteria in day review
- 261119, **v0.8.3-alpha**: Removed day view; Improved month view (only shows important and all-day events now)
- 261118, **v0.8.2-alpha**: Removed blue highlighting on every interaction
- 261117, **v0.8.1-alpha**: Improved drag navigation responsiveness; improved scroll responsiveness; fixed visual bug in multi-day events of recurrent events; fixed minor backup bugs
- 261106, **v0.8.0-alpha**: Introduce automatic backup every 2 days
- 261002, **v0.7.1-alpha**: Improved day review styling; improved review UX
- 260918, **v0.7.0-alpha**: Added day review
- 260902, **v0.6.1-alpha**: Added swipe navigation
- 260827, **v0.6.0-alpha**: Added all-day functionality; fixed major drag-and-drop bugs
- 260826, **v0.5.7-alpha**: Added drag-and-drop to web and Android
- 260804, **v0.5.6-alpha**: Added category 'career'; Cleaned up past event look
- 260721, **v0.5.5-alpha**: Event opacity, now indicator and today highlighting now update real-time; fixed status message overflowing; decreased min event size to 15 min; adjusted draft resizing hitbox
- 260719, **v0.5.4-alpha**: Fixed recurrent multi-day events; Improved categories
- 260703, **v0.5.3-alpha**: Improved event tiling
- 260626, **v0.5.2-alpha**: Improved modal UX
- 260619, **v0.5.1-alpha**: Improved category styling; improved scope modal layout
- 260617, **v0.5.0-alpha**: Introduced categories
- 260616, **v0.4.1-alpha**: Improve UI: adjust chip height
- 260616, **v0.4.0-alpha**: Introduce settings
- 260614, **v0.3.2-alpha**: make past events slightly transparent, fix minimum event height
- 260613, **v0.3.1-alpha**: Introduce now-indicator; improve multi-day UI; fix navigation resetting scroll; fix firefox warning on Android
- 260613, **v0.3.0-alpha**: Introduce exceptions to rrule
- 260611, **v0.2.3-alpha**: Prevent bad user input for time; time input UX improvement
- 260531, **v0.2.2-alpha**: Major bugfixes for notifications
- 260530, **v0.2.1-alpha**: Introduce event notifications
- 260512, **v0.1.2-alpha**: Introduce multi-day events; fix formatting
- 260508, **v0.1.1-alpha**: Introduce dark mode and quick add; major bugfixes
- 260506, **v0.1.0-alpha**: First usable Android version
- 260505, **v0.0.4-alpha**: Successful Tauri test on Android
- 260503, **v0.0.3-alpha**: Usable functionality
- 260425, **v0.0.2-alpha**: Add week view
- 260424, **v0.0.1-alpha**: Import Claude-generated scaffolding for the project

## Run

### Download for Android

Download the latest version from [the releases](https://github.com/stetai/stedule/tags) and install it. 

You may need to allow installation from unknown sources.

Furthermore, you may need to disable Play Protect in the Play Store, as the scanning prompt might bug and prevent the installation from finishing or cancelling.

### Try it out on localhost

Navigate to `stedule/frontend/` and run the following line in a terminal:
```
python -m http.server 8080
```

And navigate to http://localhost:8080 on the browser of your choice.
Click on "🗋" to open your calendar (an `.ics` file). 

Updating the calendar (by editing or adding an event) will write the changes to the same file on a Chromium browser. This is one of the most convenient options.
On Firefox browsers, a download will be triggered, allowing you to replace the original file with the new downloaded file.

### Linux, Windows Build

Coming soon...

### Apple Build

Not planned, because I don't own any Apple devices. But feel free to contribute or reach out to me if you think that the world needs it.

## Future features
- [x] Week view
- [x] Tauri packaging for Android
- [x] Recurring events
- [x] Dark mode
- [ ] Settings page
- [ ] Support for Linux
- [ ] Support for Windows

---

<div style="text-align:center;">
⢠⡶⠛⠛⠛⠛⣤  <br>
⠻⣦⣴⣿⣤⣤⡀  <br>
⣼⠃⠀⣿⠀⢀⡟  <br>
⠉⠛⠛⣿⠛⠉⣠  <br>
⠀⠀⠀⣿⠀⠀⢶  <br>
</div>
