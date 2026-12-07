import { Component } from "@angular/core";
import { NotFoundContent } from "../components/not-found-content";

@Component({ imports: [NotFoundContent], template: `<app-not-found-content />` })
export default class NotFound {}
