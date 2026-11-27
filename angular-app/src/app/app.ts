import { AfterViewInit, Component } from '@angular/core';

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements AfterViewInit {
  ngAfterViewInit(): void {
    const app = new window.SGM.Controller.AppController();
    window.SGM.app = app;
    app.start();
  }
}

interface SgmApplicationController {
  start(): void;
}

declare global {
  interface Window {
    SGM: {
      Controller: {
        AppController: new () => SgmApplicationController;
      };
      app?: SgmApplicationController;
    };
  }
}
